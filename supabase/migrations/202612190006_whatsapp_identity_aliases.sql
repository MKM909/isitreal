-- One person can reach the bot under several WhatsApp ids: a phone-number jid and a privacy
-- "LID" jid (common in groups). Every known id points to the same memory owner, so a question
-- asked in a group can be followed up in a private chat. Only hashes of the ids are stored.
create table if not exists public.whatsapp_identity_aliases (
  alias_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists whatsapp_identity_aliases_user_idx on public.whatsapp_identity_aliases(user_id);

alter table public.whatsapp_identity_aliases enable row level security;
revoke all on public.whatsapp_identity_aliases from anon, authenticated;
