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
        const body = (await request.json()) as ChatBody;
        if (!Array.isArray(body.messages)) {
          return new Response("messages required", { status: 400 });
        }
        const threadId = body.threadId;
        if (!threadId || typeof threadId !== "string") {
          return new Response("threadId required", { status: 400 });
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
              if (error) return { error: error.message };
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
                .select("id, name, phone, address, cep, preferences")
                .eq("phone", phone)
                .maybeSingle();
              if (!c) return { encontrado: false };
              const { data: pedidos } = await supabaseAdmin
                .from("orders")
                .select("order_number, items, total, status, created_at")
                .eq("customer_id", c.id)
                .order("created_at", { ascending: false })
                .limit(5);
              return { encontrado: true, cliente: c, historico: pedidos ?? [] };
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
              if (error) return { error: error.message };
              return { cliente: data };
            },
          }),
          consultar_agenda: tool({
            description:
              "Consulta horários disponíveis para retirada de bolos em uma data. Use antes de confirmar qualquer encomenda. Retorna apenas horários livres.",
            inputSchema: z.object({
              data: z.string().describe("Data no formato YYYY-MM-DD"),
            }),
            execute: async ({ data }) => {
              const slots = ["09:00", "11:00", "14:00", "16:00", "18:00"];
              const { data: ocupados, error } = await supabaseAdmin
                .from("orders")
                .select("pickup_time")
                .eq("pickup_date", data)
                .not("status", "eq", "cancelado");
              if (error) return { error: error.message };
              const taken = new Set(
                (ocupados ?? [])
                  .map((o) => (o.pickup_time ? String(o.pickup_time).slice(0, 5) : null))
                  .filter(Boolean) as string[],
              );
              const livres = slots.filter((s) => !taken.has(s));
              return {
                data,
                horarios_disponiveis: livres,
                lotado: livres.length === 0,
              };
            },
          }),
          criar_encomenda_bolo: tool({
            description:
              "Cria uma encomenda de BOLO (somente bolos são aceitos) para retirada no local. Sempre confirme com o cliente antes. Se peso >= 3 kg, exige sinal de 50%.",
            inputSchema: z.object({
              telefone: z.string().min(8),
              nome_cliente: z.string().min(1),
              tipo_bolo: z.string().min(1),
              peso_kg: z.number().positive(),
              sabores: z.string().min(1),
              recheio: z.string().min(1),
              decoracao: z.string().min(1),
              valor_total: z.number().positive(),
              data_retirada: z.string().describe("YYYY-MM-DD"),
              horario_retirada: z.string().describe("HH:MM"),
              forma_pagamento: z.string().optional(),
              observacoes: z.string().optional(),
            }),
            execute: async (input) => {
              const phone = normalizePhone(input.telefone);
              // Re-verifica slot
              const { data: conflict } = await supabaseAdmin
                .from("orders")
                .select("id")
                .eq("pickup_date", input.data_retirada)
                .eq("pickup_time", input.horario_retirada)
                .not("status", "eq", "cancelado")
                .maybeSingle();
              if (conflict)
                return {
                  error:
                    "Esse horário acabou de ser preenchido. Por favor, escolha outro horário disponível.",
                };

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
                decoracao: input.decoracao,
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
                  decoration: input.decoracao,
                  deposit_amount,
                  status,
                })
                .select("order_number, total, status, created_at")
                .single();
              if (error) return { error: error.message };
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
                  decoracao: input.decoracao,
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
            description: "Consulta o status de um pedido pelo número.",
            inputSchema: z.object({ numero_pedido: z.number().int().positive() }),
            execute: async ({ numero_pedido }) => {
              const { data, error } = await supabaseAdmin
                .from("orders")
                .select("order_number, status, total, items, created_at, updated_at")
                .eq("order_number", numero_pedido)
                .maybeSingle();
              if (error) return { error: error.message };
              if (!data) return { encontrado: false };
              return { encontrado: true, pedido: data };
            },
          }),
        };

        const result = streamText({
          model,
          system: SOFIA_SYSTEM_PROMPT,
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
