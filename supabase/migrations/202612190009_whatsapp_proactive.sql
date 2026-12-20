-- Proactive WhatsApp features: check-in follow-ups, saved files, and Status posts.
-- All server-only (service role); no client role can read these tables.

-- Check-ins the bot scheduled after someone told it about something ("I'm going to the bank tomorrow").
create table if not exists public.whatsapp_followups (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  jid text not null,
  is_group boolean not null default false,
  topic text not null,
  due_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'skipped', 'cancelled', 'failed')),
  message text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists whatsapp_followups_due_idx on public.whatsapp_followups(due_at) where status = 'pending';
create index if not exists whatsapp_followups_jid_idx on public.whatsapp_followups(jid, created_at desc);

-- Photos and files people asked the bot to keep. The bytes live in Cloudinary as authenticated assets.
create table if not exists public.whatsapp_saved_files (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  label text not null,
  description text not null default '',
  kind text not null check (kind in ('image', 'document', 'video', 'audio')),
  mime_type text not null,
  file_name text not null default '',
  public_id text not null unique,
  resource_type text not null,
  format text not null default '',
  bytes integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists whatsapp_saved_files_owner_idx on public.whatsapp_saved_files(owner_user_id, created_at desc);

-- Who sees the bot's WhatsApp Status: people who have messaged it privately.
create table if not exists public.whatsapp_status_audience (
  jid text primary key,
  last_seen_at timestamptz not null default now()
);

-- Scam alerts and daily tips the bot posted to its Status, so replies to a post get its context.
create table if not exists public.whatsapp_status_posts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('alert', 'tip')),
  topic text not null,
  caption text not null,
  details jsonb not null default '{}'::jsonb,
  message_id text,
  status text not null default 'draft' check (status in ('draft', 'posted', 'failed')),
  created_at timestamptz not null default now(),
  posted_at timestamptz
);
create index if not exists whatsapp_status_posts_recent_idx on public.whatsapp_status_posts(created_at desc);
create index if not exists whatsapp_status_posts_message_idx on public.whatsapp_status_posts(message_id);

alter table public.whatsapp_followups enable row level security;
alter table public.whatsapp_saved_files enable row level security;
alter table public.whatsapp_status_audience enable row level security;
alter table public.whatsapp_status_posts enable row level security;
revoke all on public.whatsapp_followups from anon, authenticated;
revoke all on public.whatsapp_saved_files from anon, authenticated;
revoke all on public.whatsapp_status_audience from anon, authenticated;
revoke all on public.whatsapp_status_posts from anon, authenticated;
