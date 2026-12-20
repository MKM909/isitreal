-- Ava's sticker library: stickers people sent her, checked by a model before she may use them.
-- Rejected stickers are remembered (by hash) so they're never checked or stored again.
create table if not exists public.whatsapp_stickers (
  id uuid primary key default gen_random_uuid(),
  sha256 text not null unique,
  status text not null check (status in ('approved', 'rejected')),
  mood text not null default '',
  description text not null default '',
  use_when text not null default '',
  animated boolean not null default false,
  public_id text unique,
  format text not null default 'webp',
  uses integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists whatsapp_stickers_mood_idx on public.whatsapp_stickers(status, mood);

alter table public.whatsapp_stickers enable row level security;
revoke all on public.whatsapp_stickers from anon, authenticated;
