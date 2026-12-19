-- Long-term WhatsApp chat memory on the existing graph store.
-- Each WhatsApp chat gets its own Supabase Auth user (no password, no real email),
-- so its personal scope, cases, conversation nodes and preference nodes reuse the
-- same tables, RLS and cascade deletes as portal users. Only a hash of the chat id is stored.
create table if not exists public.whatsapp_identities (
  chat_hash text primary key,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

alter table public.whatsapp_identities enable row level security;
revoke all on public.whatsapp_identities from anon, authenticated;

create index if not exists memory_nodes_conversation_recent_idx
  on public.memory_nodes(owner_user_id, node_type, created_at desc)
  where node_type in ('conversation', 'preference');
