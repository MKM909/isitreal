-- Link a WhatsApp chat to a portal account with a short-lived one-time code.
-- The portal shows the code; the person sends "LINK <code>" to the bot from their WhatsApp.
-- Once linked, the account's preferences shape WhatsApp replies, WhatsApp checks appear in the
-- portal case history, and the account's trusted-contact alerts apply to them.
alter table public.whatsapp_identities
  add column if not exists linked_user_id uuid references auth.users(id) on delete set null;

create index if not exists whatsapp_identities_linked_user_idx on public.whatsapp_identities(linked_user_id);

create table if not exists public.whatsapp_link_codes (
  code_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists whatsapp_link_codes_user_idx on public.whatsapp_link_codes(user_id);

alter table public.whatsapp_link_codes enable row level security;
revoke all on public.whatsapp_link_codes from anon, authenticated;
