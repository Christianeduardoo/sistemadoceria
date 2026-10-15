import { createFileRoute } from "@tanstack/react-router";
import { convertToModelMessages, stepCountIs, streamText, tool, type UIMessage } from "ai";
import { z } from "zod";
import { createLovableAiGatewayProvider } from "@/lib/ai-gateway.server";
import { SOFIA_SYSTEM_PROMPT } from "@/lib/sofia-prompt";

type ChatBody = { messages?: unknown; threadId?: string };

function normalizePhone(p: string) {
  return p.replace(/\D/g, "");
}

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const raw = await request.text();
        if (raw.length > 200_000) return new Response("Mensagem muito grande.", { status: 413 });
        let body: ChatBody;
        try {
          body = JSON.parse(raw) as ChatBody;
        } catch {
          return new Response("Requisição inválida.", { status: 400 });
        }
        if (!Array.isArray(body.messages) || body.messages.length === 0) {
          return new Response("Requisição inválida.", { status: 400 });
        }
        const threadId = body.threadId;
        if (!threadId || typeof threadId !== "string" || !z.string().uuid().safeParse(threadId).success) {
          return new Response("Requisição inválida.", { status: 400 });
        }
        // Keep only recent history to cap AI cost.
        body.messages = (body.messages as unknown[]).slice(-40);
        const lastText = [...(body.messages as UIMessage[])]
          .reverse()
          .find((m) => m.role === "user")
          ?.parts?.find((p) => p.type === "text")?.text ?? "";
        if (lastText.length > 2000) {
          return new Response("Mensagem muito longa (máx. 2000 caracteres).", { status: 413 });
        }

        const key = process.env.LOVABLE_API_KEY;
        if (!key) return new Response("Missing LOVABLE_API_KEY", { status: 500 });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        // Check handoff state — if a human agent is handling, just persist the
        // user message and return an empty stream (no bot reply).
        const { data: threadRow } = await supabaseAdmin
          .from("chat_threads")
          .select("handoff_status")
          .eq("id", threadId)
          .maybeSingle();
        const handoffActive =
          threadRow?.handoff_status === "aguardando" ||
          threadRow?.handoff_status === "em_atendimento";

        // Save the user message(s) that aren't yet persisted.
        const incoming = body.messages as UIMessage[];
        const lastUser = [...incoming].reverse().find((m) => m.role === "user");
        if (lastUser) {
          await supabaseAdmin.from("chat_messages").insert({
            thread_id: threadId,
            role: "user",
            parts: lastUser.parts as unknown as never,
          });

          const text =
            lastUser.parts?.find((p) => p.type === "text")?.text?.slice(0, 60) ?? "";
          if (text) {
            await supabaseAdmin
              .from("chat_threads")
              .update({ title: text, updated_at: new Date().toISOString() })
              .eq("id", threadId)
              .eq("title", "Nova conversa");
          }
          await supabaseAdmin
            .from("chat_threads")
            .update({ updated_at: new Date().toISOString() })
            .eq("id", threadId);
        }

        if (handoffActive) {
          // Return an empty UI message stream — no bot reply while agent is on.
          const stream = new ReadableStream({
            start(controller) {
              controller.enqueue(
                new TextEncoder().encode(
                  `data: ${JSON.stringify({ type: "finish" })}\n\n`,
                ),
              );
              controller.close();
            },
          });
          return new Response(stream, {
            headers: {
              "Content-Type": "text/event-stream",
              "Cache-Control": "no-cache",
              "x-vercel-ai-ui-message-stream": "v1",
            },
          });
        }

        const gateway = createLovableAiGatewayProvider(key);
        const model = gateway("google/gemini-3-flash-preview");

        const tools = {
          listar_produtos: tool({
            description:
              "Lista os produtos disponíveis do cardápio da confeitaria. Use sempre antes de mencionar preço, sabor ou disponibilidade.",
            inputSchema: z.object({
              categoria: z.string().optional().describe("Filtro opcional por categoria: Bolos, Tortas, Doces, Cupcakes"),
            }),
            execute: async ({ categoria }) => {
              let q = supabaseAdmin
                .from("products")
                .select("id, name, category, description, price, flavors, sizes")
                .eq("available", true);
              if (categoria) q = q.ilike("category", categoria);
              const { data, error } = await q;
              if (error) return { error: "Não foi possível concluir agora." };
              return { produtos: data ?? [] };
            },
          }),
          consultar_cep: tool({
            description: "Consulta um CEP brasileiro e retorna o endereço (rua, bairro, cidade, estado).",
            inputSchema: z.object({ cep: z.string().min(8).max(9) }),
            execute: async ({ cep }) => {
              const clean = cep.replace(/\D/g, "");
              if (clean.length !== 8) return { error: "CEP inválido" };
              try {
                const r = await fetch(`https://viacep.com.br/ws/${clean}/json/`);
                const j = (await r.json()) as Record<string, string>;
                if (j.erro) return { error: "CEP não encontrado" };
                return {
                  cep: j.cep,
                  rua: j.logradouro,
                  bairro: j.bairro,
                  cidade: j.localidade,
                  estado: j.uf,
                };
              } catch (e) {
                return { error: "Falha ao consultar CEP" };
              }
            },
          }),
          buscar_cliente: tool({
            description:
              "Busca cliente pelo telefone, retornando nome, endereço e histórico recente de pedidos.",
            inputSchema: z.object({ telefone: z.string().min(8) }),
            execute: async ({ telefone }) => {
              const phone = normalizePhone(telefone);
              const { data: c } = await supabaseAdmin
                .from("customers")
                .select("id, name, preferences")
                .eq("phone", phone)
                .maybeSingle();
              if (!c) return { encontrado: false };
              const { data: pedidos } = await supabaseAdmin
                .from("orders")
                .select("order_number, status, created_at")
                .eq("customer_id", c.id)
                .order("created_at", { ascending: false })
                .limit(3);
              // Minimal data only: never return address/full phone to the model.
              return {
                encontrado: true,
                cliente: { primeiro_nome: (c.name ?? "").split(" ")[0], preferencias: c.preferences },
                historico: pedidos ?? [],
              };
            },
          }),
          salvar_cliente: tool({
            description:
              "Salva ou atualiza dados do cliente (upsert por telefone). Use após coletar dados do cliente.",
            inputSchema: z.object({
              telefone: z.string().min(8),
              nome: z.string().optional(),
              endereco: z.string().optional(),
              cep: z.string().optional(),
              preferencias: z.string().optional(),
            }),
            execute: async ({ telefone, nome, endereco, cep, preferencias }) => {
              const phone = normalizePhone(telefone);
              const { data, error } = await supabaseAdmin
                .from("customers")
                .upsert(
                  {
                    phone,
                    name: nome,
                    address: endereco,
                    cep,
                    preferences: preferencias,
                  },
                  { onConflict: "phone" },
                )
                .select("id, name, phone, address")
                .single();
              if (error) return { error: "Não foi possível concluir agora." };
              return { cliente: data };
            },
          }),
          consultar_agenda: tool({
            description:
              "Consulta horários disponíveis para retirada de bolos em uma data. Use antes de confirmar qualquer encomenda. Retorna apenas horários livres respeitando: capacidade da manhã (até 15 bolos), capacidade da tarde, bloqueio de domingos (sem produção) e prazo de sábado 15h para retiradas no domingo.",
            inputSchema: z.object({
              data: z.string().describe("Data no formato YYYY-MM-DD"),
            }),
            execute: async ({ data }) => {
              const { loadSettings, computeAgenda } = await import(
                "@/lib/scheduling.server"
              );
              const settings = await loadSettings(supabaseAdmin);
              return await computeAgenda(supabaseAdmin, data, settings);
            },
          }),
          criar_encomenda_bolo: tool({
            description:
              "Cria uma encomenda de BOLO (somente bolos são aceitos) para retirada no local. Sempre confirme com o cliente antes. A confeitaria trabalha apenas com decoração padrão — NUNCA pergunte sobre tema/personalização. Se peso >= 3 kg, exige sinal de 50%.",
            inputSchema: z.object({
              telefone: z.string().min(8),
              nome_cliente: z.string().min(1),
              tipo_bolo: z.string().min(1),
              peso_kg: z.number().positive(),
              sabores: z.string().min(1),
              recheio: z.string().min(1),
              valor_total: z.number().positive(),
              data_retirada: z.string().describe("YYYY-MM-DD"),
              horario_retirada: z.string().describe("HH:MM"),
              forma_pagamento: z.string().optional(),
              observacoes: z.string().optional(),
            }),
            execute: async (input) => {
              const phone = normalizePhone(input.telefone);
              const { loadSettings, computeAgenda, isPickupDateAcceptable } =
                await import("@/lib/scheduling.server");
              const settings = await loadSettings(supabaseAdmin);

              // 1. Sunday / cutoff check
              const acceptable = isPickupDateAcceptable(
                input.data_retirada,
                settings,
              );
              if (!acceptable.ok) {
                return { error: acceptable.reason ?? "Data indisponível." };
              }

              // 2. Slot must currently be free (capacity + per-slot)
              const agenda = await computeAgenda(
                supabaseAdmin,
                input.data_retirada,
                settings,
              );
              if (!agenda.horarios_disponiveis.includes(input.horario_retirada)) {
                if (agenda.manha_lotada &&
                    settings.morning_slots.includes(input.horario_retirada)) {
                  return {
                    error:
                      "Os horários da manhã já atingiram nossa capacidade máxima de produção 😊 Posso verificar os horários disponíveis da tarde para você.",
                    horarios_disponiveis: agenda.horarios_disponiveis,
                  };
                }
                return {
                  error:
                    "Esse horário não está mais disponível. Por favor, escolha outro horário.",
                  horarios_disponiveis: agenda.horarios_disponiveis,
                };
              }

              const { data: cust } = await supabaseAdmin
                .from("customers")
                .upsert(
                  { phone, name: input.nome_cliente },
                  { onConflict: "phone" },
                )
                .select("id, name, phone")
                .single();

              const requires_deposit = input.peso_kg >= 3;
              const deposit_amount = requires_deposit
                ? Math.round(input.valor_total * 0.5 * 100) / 100
                : 0;
              const status = requires_deposit ? "aguardando_sinal" : "recebido";

              const item = {
                produto: input.tipo_bolo,
                peso_kg: input.peso_kg,
                sabores: input.sabores,
                recheio: input.recheio,
                decoracao: "Padrão da confeitaria",
                quantidade: 1,
                preco_unitario: input.valor_total,
              };

              const { data: order, error } = await supabaseAdmin
                .from("orders")
                .insert({
                  customer_id: cust?.id ?? null,
                  customer_snapshot: { nome: input.nome_cliente, telefone: phone },
                  items: [item],
                  subtotal: input.valor_total,
                  delivery_fee: 0,
                  total: input.valor_total,
                  payment_method: input.forma_pagamento ?? null,
                  delivery_address: null,
                  notes: input.observacoes,
                  pickup_date: input.data_retirada,
                  pickup_time: input.horario_retirada,
                  cake_weight_kg: input.peso_kg,
                  filling: input.recheio,
                  decoration: "Padrão da confeitaria",
                  deposit_amount,
                  status,
                })
                .select("order_number, total, status, created_at")
                .single();
              if (error) return { error: "Não foi possível concluir agora." };
              return {
                sucesso: true,
                numero_pedido: order.order_number,
                criado_em: order.created_at,
                cliente: { nome: input.nome_cliente, telefone: phone },
                bolo: {
                  tipo: input.tipo_bolo,
                  peso_kg: input.peso_kg,
                  sabores: input.sabores,
                  recheio: input.recheio,
                  decoracao: "Padrão da confeitaria",
                },
                retirada: {
                  data: input.data_retirada,
                  horario: input.horario_retirada,
                  local: "Retirada na loja",
                },
                valor_total: input.valor_total,
                sinal_necessario: requires_deposit,
                valor_sinal: deposit_amount,
                forma_pagamento: input.forma_pagamento ?? null,
                observacoes: input.observacoes ?? null,
                status: order.status,
              };
            },
          }),
          solicitar_atendente: tool({
            description:
              "Encaminha o cliente para uma atendente humana. Use quando o cliente pedir ajuda, falar com pessoa, orçamento personalizado ou estiver fora do fluxo.",
            inputSchema: z.object({
              telefone: z.string().min(8),
              motivo: z.string().min(2),
              nome: z.string().optional(),
            }),
            execute: async ({ telefone, motivo, nome }) => {
              const phone = normalizePhone(telefone);
              await supabaseAdmin
                .from("customers")
                .upsert({ phone, name: nome }, { onConflict: "phone" });
              await supabaseAdmin
                .from("chat_threads")
                .update({
                  handoff_status: "aguardando",
                  handoff_requested_at: new Date().toISOString(),
                  customer_phone: phone,
                  customer_name: nome ?? null,
                })
                .eq("id", threadId);
              return {
                handoff: true,
                telefone: phone,
                motivo,
                mensagem:
                  "Perfeito 😊 Uma de nossas atendentes irá continuar seu atendimento em instantes. Por favor, aguarde.",
              };
            },
          }),
          consultar_pedido: tool({
            description:
              "Consulta o status de um pedido pelo número. Exige o telefone do cliente que fez o pedido.",
            inputSchema: z.object({
              numero_pedido: z.number().int().positive(),
              telefone: z.string().min(8).max(20),
            }),
            execute: async ({ numero_pedido, telefone }) => {
              const phone = normalizePhone(telefone);
              const { data, error } = await supabaseAdmin
                .from("orders")
                .select("order_number, status, total, items, created_at, updated_at, customers(phone)")
                .eq("order_number", numero_pedido)
                .maybeSingle();
              if (error) return { error: "Não foi possível consultar agora." };
              const ownerPhone = (data as { customers?: { phone?: string } | null } | null)?.customers?.phone;
              if (!data || !ownerPhone || ownerPhone !== phone) return { encontrado: false };
              const { customers: _c, ...pedido } = data as Record<string, unknown>;
              return { encontrado: true, pedido };
            },
          }),
        };

        const now = new Date();
        const todayISO = new Intl.DateTimeFormat("en-CA", {
          timeZone: "America/Sao_Paulo",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(now);
        const todayHuman = new Intl.DateTimeFormat("pt-BR", {
          timeZone: "America/Sao_Paulo",
          weekday: "long",
          day: "2-digit",
          month: "long",
          year: "numeric",
        }).format(now);
        const currentYear = todayISO.slice(0, 4);
        const dateContext = `\n\nCONTEXTO DE DATA (use SEMPRE como referência do "hoje"):\n- Data atual: ${todayHuman} (${todayISO})\n- Ano corrente: ${currentYear}\n\nREGRAS DE DATA\n- Sempre utilize a data atual acima como "hoje". NUNCA use anos fixos como 2024 ou 2025.\n- Quando o cliente informar apenas dia/mês (ex.: "15/08", "20 de setembro", "dia 12") complete automaticamente com o ANO CORRENTE (${currentYear}).\n- Se a data informada (dia/mês do ano corrente) já passou em relação a hoje, pergunte: "Essa data já passou neste ano 😊 Você deseja agendar para o próximo ano ou informar outra data?" — NUNCA crie pedido para data passada.\n- Para "sábado", "domingo", "amanhã" etc., calcule a próxima ocorrência a partir de hoje.\n- Ao chamar consultar_agenda e criar_encomenda_bolo, envie a data no formato YYYY-MM-DD já com o ano correto.`;

        const result = streamText({
          model,
          system: SOFIA_SYSTEM_PROMPT + dateContext,
          messages: await convertToModelMessages(incoming),
          tools,
          stopWhen: stepCountIs(50),
        });

        return result.toUIMessageStreamResponse({
          originalMessages: incoming,
          onFinish: async ({ messages }) => {
            const last = messages[messages.length - 1];
            if (last && last.role === "assistant") {
              await supabaseAdmin.from("chat_messages").insert({
                thread_id: threadId,
                role: "assistant",
                parts: last.parts as unknown as never,
              });
              await supabaseAdmin
                .from("chat_threads")
                .update({ updated_at: new Date().toISOString() })
                .eq("id", threadId);
            }
          },
        });
      },
    },
  },
});
