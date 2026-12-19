-- Conversation-style corpus: short, scrubbed exchanges between real people (built by
-- scripts/build-style-corpus.ts) that the WhatsApp bot uses as tone examples before replying.
-- Server-only: no client role can read it.
create table if not exists public.style_examples (
  id bigint generated always as identity primary key,
  intent text not null,
  context text not null,
  reply text[] not null,
  features jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.style_profile (
  id text primary key,
  profile jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.style_examples enable row level security;
alter table public.style_profile enable row level security;
revoke all on public.style_examples from anon, authenticated;
revoke all on public.style_profile from anon, authenticated;
