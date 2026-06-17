## Visão geral

Adicionar handoff humano completo ao chatbot da Sofia. O cliente pode pedir atendente; a thread entra numa fila; uma atendente assume, conversa em tempo real, finaliza ou devolve ao bot. Tudo persistido, com permissões e logs.

## Modelo de dados (migration)

Adicionar à tabela `chat_threads`:
- `handoff_status` (enum): `bot` (padrão), `aguardando`, `em_atendimento`, `finalizado`, `retornado_bot`
- `handoff_requested_at`, `handoff_taken_at`, `handoff_ended_at` (timestamptz)
- `assigned_agent_id` (uuid → auth.users), `assigned_agent_name` (text)
- `customer_name`, `customer_phone` (já existe)
- `last_message_at`, `last_message_preview` (text) — atualizados por trigger em `chat_messages`

Novo enum em `app_role`: adicionar `'agent'` (além de `admin`).

Nova tabela `handoff_events` (log): `id, thread_id, agent_id, agent_name, event_type ('assumiu'|'finalizou'|'retornou_bot'|'transferiu'|'mensagem'), payload jsonb, created_at`.

GRANTs: `authenticated` (RLS via `has_role('admin')` OR `has_role('agent')`), `service_role` ALL.

Realtime: `ALTER PUBLICATION supabase_realtime ADD TABLE chat_threads, chat_messages, handoff_events`.

## Backend (server functions)

`src/lib/handoff.functions.ts` (todas protegidas com `requireSupabaseAuth` + check de role admin/agent, exceto a primeira):

- `requestHandoff({ threadId, customerName?, customerPhone? })` — pública (sem auth). Marca thread `aguardando`, registra timestamp, insere mensagem do sistema visível ao cliente.
- `listHandoffQueue()` — retorna threads com status `aguardando`/`em_atendimento` + dados do cliente + última mensagem.
- `takeHandoff({ threadId })` — só se `aguardando`. Seta `em_atendimento`, `assigned_agent_id`, log `assumiu`.
- `sendAgentMessage({ threadId, text })` — insere `chat_messages` com role `assistant` e `parts:[{type:'text', text, agent:true}]`; log `mensagem`.
- `endHandoff({ threadId })` — status `finalizado`, log `finalizou`.
- `returnToBot({ threadId })` — status `retornado_bot` → reativa bot (na prática volta para `bot`), log `retornou_bot`, mensagem ao cliente.

## API chat (`src/routes/api/chat.ts`)

No início do handler, ler `handoff_status` da thread. Se for `aguardando` ou `em_atendimento`, **NÃO** chamar o modelo — apenas gravar a mensagem do cliente e responder com stream vazio (ou mensagem fixa "Aguarde, uma atendente irá responder").

Tool `solicitar_atendente` passa a chamar `requestHandoff` internamente.

## Frontend cliente (`src/routes/chat.$threadId.tsx`)

- Botão fixo abaixo do header / acima do input: **"Falar com uma Atendente"** → chama `requestHandoff` → toast "Perfeito 😊 Uma de nossas atendentes irá continuar...".
- Se thread `aguardando`/`em_atendimento`: desabilitar bot, mostrar banner de status e ainda permitir enviar mensagens (irão pra atendente via canal realtime).
- Subscrever `chat_messages` por `thread_id` para receber mensagens da atendente em tempo real.
- Fallback "atendentes ocupadas": se `aguardando` há mais de X min sem assumir, mostrar mensagem para deixar contato (apenas UI).

## Painel admin — nova rota `/admin/atendimentos`

`src/routes/_authenticated/admin.atendimentos.tsx`:

- Lista (coluna esquerda): fila ordenada por `handoff_requested_at` asc. Cada item: nome, telefone, hora, status (badge), última mensagem (preview). Realtime subscribe em `chat_threads` filtrando status relevantes. Badge pulsante para novas `aguardando`.
- Painel direito (conversa selecionada): histórico completo (`chat_messages` + subscribe), dados do cliente (`customers` por telefone), pedidos (`orders` por `customer_id`).
- Botões contextuais: **Assumir Atendimento** (se aguardando), **Finalizar** + **Retornar ao Chatbot** (se em_atendimento e atribuído ao usuário atual).
- Caixa de envio: textarea + enviar → `sendAgentMessage`.

Adicionar item "Atendimentos" no nav de `_authenticated.tsx` com badge de contagem (`aguardando`).

## Segurança e logs

- RLS: políticas em `chat_threads`/`chat_messages`/`handoff_events` permitem leitura/escrita para `has_role(auth.uid(),'admin') OR has_role(auth.uid(),'agent')`.
- `requestHandoff` é pública mas só altera campos específicos via `supabaseAdmin` (validação: thread existe).
- `handoff_events` registra: assumir, finalizar, retornar, mensagens (inclui texto truncado).

## Fora do escopo desta rodada

- Transferência entre atendentes (estrutura pronta no enum de eventos, sem UI).
- Notificações por som/push (apenas destaque visual + contagem).
- Domínio "agent" managed via UI — por enquanto roles são atribuídas por SQL/admin existente.

## Ordem de execução

1. Migration (schema + RLS + realtime + role `agent`).
2. `handoff.functions.ts` + atualização de `api/chat.ts`.
3. UI cliente (botão + banner + realtime).
4. Painel `/admin/atendimentos` + nav.
5. Smoke test via preview.
