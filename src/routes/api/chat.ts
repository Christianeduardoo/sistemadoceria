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

        // Save the user message(s) that aren't yet persisted.
        const incoming = body.messages as UIMessage[];
        const lastUser = [...incoming].reverse().find((m) => m.role === "user");
        if (lastUser) {
          await supabaseAdmin.from("chat_messages").insert({
            thread_id: threadId,
            role: "user",
            parts: lastUser.parts as unknown as never,
          });

          // Update thread title from first user message if still default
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
          criar_pedido: tool({
            description:
              "Cria um pedido após confirmação explícita do cliente. Calcule subtotal somando preço * quantidade. Taxa de entrega padrão R$ 10,00 quando há endereço.",
            inputSchema: z.object({
              telefone: z.string().min(8),
              nome_cliente: z.string().min(1),
              itens: z
                .array(
                  z.object({
                    produto: z.string(),
                    sabor: z.string().optional(),
                    tamanho: z.string().optional(),
                    quantidade: z.number().int().positive(),
                    preco_unitario: z.number().nonnegative(),
                    observacoes: z.string().optional(),
                  }),
                )
                .min(1),
              endereco_entrega: z.string().min(3),
              forma_pagamento: z.string().min(2),
              taxa_entrega: z.number().nonnegative().default(10),
              observacoes: z.string().optional(),
            }),
            execute: async ({
              telefone,
              nome_cliente,
              itens,
              endereco_entrega,
              forma_pagamento,
              taxa_entrega,
              observacoes,
            }) => {
              const phone = normalizePhone(telefone);
              const { data: cust } = await supabaseAdmin
                .from("customers")
                .upsert(
                  { phone, name: nome_cliente, address: endereco_entrega },
                  { onConflict: "phone" },
                )
                .select("id, name, phone, address")
                .single();

              const subtotal = itens.reduce(
                (s, i) => s + i.preco_unitario * i.quantidade,
                0,
              );
              const total = subtotal + (taxa_entrega ?? 0);

              const { data: order, error } = await supabaseAdmin
                .from("orders")
                .insert({
                  customer_id: cust?.id ?? null,
                  customer_snapshot: { nome: nome_cliente, telefone: phone },
                  items: itens,
                  subtotal,
                  delivery_fee: taxa_entrega ?? 0,
                  total,
                  payment_method: forma_pagamento,
                  delivery_address: endereco_entrega,
                  notes: observacoes,
                  status: "recebido",
                })
                .select("order_number, total, status, created_at")
                .single();
              if (error) return { error: error.message };
              return {
                sucesso: true,
                numero_pedido: order.order_number,
                criado_em: order.created_at,
                cliente: { nome: nome_cliente, telefone: phone },
                endereco: endereco_entrega,
                itens,
                subtotal,
                taxa_entrega: taxa_entrega ?? 0,
                total: order.total,
                forma_pagamento,
                observacoes: observacoes ?? null,
                status: order.status,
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
