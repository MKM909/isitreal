-- Durable WhatsApp (Baileys) session for the Render web service, whose filesystem is ephemeral.
-- Holds live account keys: service-role access only, no policies for anon/authenticated users.
create table if not exists public.whatsapp_session_store (
  session_id text not null,
  key text not null,
  value text not null,
  updated_at timestamptz not null default now(),
  primary key (session_id, key)
);

alter table public.whatsapp_session_store enable row level security;
revoke all on public.whatsapp_session_store from anon, authenticated;
