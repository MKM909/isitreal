create extension if not exists vector with schema extensions;

create type public.memory_scope_type as enum ('user', 'family', 'group', 'community');
create type public.memory_visibility as enum ('private', 'shared_summary');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  language text not null default 'English',
  region text not null default 'Nigeria',
  explanation_detail text not null default 'balanced'
    check (explanation_detail in ('brief', 'balanced', 'detailed')),
  topics text[] not null default '{}',
  community_opt_in boolean not null default false,
  alert_preferences jsonb not null default '{"highRiskFindings": false, "reportedInteractions": false}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.memory_scopes (
  id uuid primary key default gen_random_uuid(),
  kind public.memory_scope_type not null,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  label text not null default '',
  created_at timestamptz not null default now(),
  unique (id, kind)
);

create unique index memory_scopes_one_user_scope
  on public.memory_scopes(owner_user_id) where kind = 'user';

create table public.scope_memberships (
  scope_id uuid not null references public.memory_scopes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (scope_id, user_id)
);

create index scope_memberships_user_idx on public.scope_memberships(user_id, scope_id);

create table public.investigation_cases (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.memory_scopes(id) on delete cascade,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  channel text not null default 'portal' check (channel in ('portal', 'whatsapp', 'group')),
  status text not null default 'complete'
    check (status in ('queued', 'investigating', 'complete', 'needs_follow_up', 'failed')),
  title text not null,
  original_submission text not null default '',
  submitted_urls text[] not null default '{}',
  response jsonb,
  last_checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (scope_id, id)
);

create index investigation_cases_owner_recent_idx
  on public.investigation_cases(owner_user_id, created_at desc);
create index investigation_cases_scope_recent_idx
  on public.investigation_cases(scope_id, created_at desc);

create table public.memory_nodes (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.memory_scopes(id) on delete cascade,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  case_id uuid,
  node_type text not null check (node_type in (
    'case', 'submission', 'claim', 'organization', 'person_or_entity', 'domain',
    'url', 'source', 'evidence', 'finding', 'reported_action', 'conversation', 'preference'
  )),
  visibility public.memory_visibility not null default 'private',
  label text not null default '',
  content text not null default '',
  properties jsonb not null default '{}'::jsonb,
  embedding extensions.vector(1024),
  search_vector tsvector generated always as (
    setweight(to_tsvector('simple', coalesce(label, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(content, '')), 'B')
  ) stored,
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  recorded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (scope_id, id),
  foreign key (scope_id, case_id)
    references public.investigation_cases(scope_id, id) on delete cascade
);

create index memory_nodes_case_idx on public.memory_nodes(case_id) where case_id is not null;
create index memory_nodes_scope_type_idx on public.memory_nodes(scope_id, node_type, created_at desc);
create index memory_nodes_search_idx on public.memory_nodes using gin(search_vector);
create index memory_nodes_embedding_idx on public.memory_nodes
  using hnsw (embedding extensions.vector_cosine_ops) where embedding is not null;

create table public.memory_edges (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.memory_scopes(id) on delete cascade,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  from_node_id uuid not null,
  to_node_id uuid not null,
  relation text not null,
  source_evidence_id uuid,
  confidence double precision check (confidence is null or (confidence >= 0 and confidence <= 1)),
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  recorded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  foreign key (scope_id, from_node_id) references public.memory_nodes(scope_id, id) on delete cascade,
  foreign key (scope_id, to_node_id) references public.memory_nodes(scope_id, id) on delete cascade
);

create index memory_edges_from_idx on public.memory_edges(scope_id, from_node_id);
create index memory_edges_to_idx on public.memory_edges(scope_id, to_node_id);

create table public.case_messages (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.memory_scopes(id) on delete cascade,
  case_id uuid not null,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  citation_node_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  foreign key (scope_id, case_id) references public.investigation_cases(scope_id, id) on delete cascade
);

create index case_messages_case_recent_idx on public.case_messages(case_id, created_at);

create table public.case_attachments (
  id uuid primary key default gen_random_uuid(),
  scope_id uuid not null references public.memory_scopes(id) on delete cascade,
  case_id uuid not null,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null default 'cloudinary' check (provider = 'cloudinary'),
  asset_public_id text not null unique check (asset_public_id ~ '^isitreal/[a-f0-9-]{36}/[a-f0-9-]{36}$'),
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  byte_size bigint not null check (byte_size between 1 and 4194304),
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  extracted_text text not null default '',
  created_at timestamptz not null default now(),
  foreign key (scope_id, case_id) references public.investigation_cases(scope_id, id) on delete cascade
);

create index case_attachments_case_idx on public.case_attachments(case_id, owner_user_id);

create table public.trusted_contacts (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null,
  phone_e164 text,
  email text not null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked')),
  accepted_user_id uuid references auth.users(id) on delete set null,
  alert_high_risk boolean not null default false,
  alert_reported_interactions boolean not null default false,
  contact_consented_high_risk boolean not null default false,
  contact_consented_reported_interactions boolean not null default false,
  share_contact_email boolean not null default false,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (owner_user_id, email),
  check (phone_e164 is not null or length(email) > 3),
  check ((status = 'accepted') = (accepted_user_id is not null)),
  check ((status = 'accepted') = (accepted_at is not null))
);

create index trusted_contacts_owner_idx on public.trusted_contacts(owner_user_id, created_at desc);
create index trusted_contacts_accepted_user_idx on public.trusted_contacts(accepted_user_id, created_at desc) where accepted_user_id is not null;

create table public.trusted_contact_invitations (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.trusted_contacts(id) on delete cascade,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  invited_email text not null,
  contact_display_name text not null,
  owner_display_name text not null default '',
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  check ((status = 'accepted') = (accepted_at is not null))
);

create index trusted_contact_invitations_owner_idx on public.trusted_contact_invitations(owner_user_id, created_at desc);
create index trusted_contact_invitations_email_idx on public.trusted_contact_invitations(lower(invited_email), expires_at)
  where status = 'pending';

create table public.family_alerts (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.trusted_contacts(id) on delete cascade,
  case_id uuid not null references public.investigation_cases(id) on delete cascade,
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  monitor_display_name text not null default '',
  event_type text not null check (event_type in ('high_risk_finding', 'reported_interaction')),
  summary text not null,
  advice text[] not null default '{}',
  sources jsonb not null default '[]'::jsonb,
  reported_action text,
  contact_email text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index family_alerts_contact_case_event_idx on public.family_alerts(contact_id, case_id, event_type);
create index family_alerts_recipient_recent_idx on public.family_alerts(recipient_user_id, created_at desc);

create table public.semantic_context_cache (
  id uuid primary key default gen_random_uuid(),
  intent text not null,
  knowledge_version text not null,
  query_terms text[] not null default '{}',
  fact_ids text[] not null default '{}',
  embedding extensions.vector(1024) not null,
  approved boolean not null default false,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index semantic_context_cache_lookup_idx
  on public.semantic_context_cache(intent, knowledge_version, expires_at)
  where approved = true;
create index semantic_context_cache_embedding_idx on public.semantic_context_cache
  using hnsw (embedding extensions.vector_cosine_ops) where approved = true;

alter table public.profiles enable row level security;
alter table public.memory_scopes enable row level security;
alter table public.scope_memberships enable row level security;
alter table public.investigation_cases enable row level security;
alter table public.memory_nodes enable row level security;
alter table public.memory_edges enable row level security;
alter table public.case_messages enable row level security;
alter table public.case_attachments enable row level security;
alter table public.trusted_contacts enable row level security;
alter table public.trusted_contact_invitations enable row level security;
alter table public.family_alerts enable row level security;
alter table public.semantic_context_cache enable row level security;

grant select, update on public.profiles to authenticated;
grant select on public.memory_scopes, public.scope_memberships to authenticated;
grant select, insert, update, delete on public.investigation_cases to authenticated;
grant select, insert, update, delete on public.memory_nodes to authenticated;
grant select, insert, delete on public.memory_edges to authenticated;
grant select, insert on public.case_messages to authenticated;
grant select, insert on public.case_attachments to authenticated;
revoke all on public.trusted_contacts from anon, authenticated;
revoke all on public.trusted_contact_invitations from anon, authenticated;
grant select, insert, delete on public.trusted_contacts to authenticated;
grant insert on public.trusted_contact_invitations to authenticated;
grant select on public.family_alerts to authenticated;
grant update (read_at) on public.family_alerts to authenticated;

create policy "profiles: read own" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "profiles: update own" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "scopes: read membership" on public.memory_scopes for select to authenticated
  using (exists (
    select 1 from public.scope_memberships m
    where m.scope_id = id and m.user_id = (select auth.uid()) and m.accepted_at is not null
  ) and (kind <> 'community' or exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and p.community_opt_in = true
  )));
create policy "scopes: create own user scope" on public.memory_scopes for insert to authenticated
  with check (kind = 'user' and owner_user_id = (select auth.uid()));

create policy "memberships: read own" on public.scope_memberships for select to authenticated
  using (user_id = (select auth.uid()));

create policy "cases: read own or group membership" on public.investigation_cases for select to authenticated
  using (
    owner_user_id = (select auth.uid()) or exists (
      select 1 from public.memory_scopes s
      join public.scope_memberships m on m.scope_id = s.id
      where s.id = investigation_cases.scope_id and s.kind = 'group'
        and m.user_id = (select auth.uid()) and m.accepted_at is not null
    )
  );
create policy "cases: create own personal case" on public.investigation_cases for insert to authenticated
  with check (
    owner_user_id = (select auth.uid()) and exists (
      select 1 from public.memory_scopes s
      where s.id = scope_id and s.owner_user_id = (select auth.uid()) and s.kind = 'user'
    )
  );
create policy "cases: update own" on public.investigation_cases for update to authenticated
  using (owner_user_id = (select auth.uid())) with check (owner_user_id = (select auth.uid()));
create policy "cases: delete own" on public.investigation_cases for delete to authenticated
  using (owner_user_id = (select auth.uid()));

create policy "nodes: read authorized scope" on public.memory_nodes for select to authenticated
  using (
    exists (
      select 1 from public.scope_memberships m
      where m.scope_id = memory_nodes.scope_id and m.user_id = (select auth.uid()) and m.accepted_at is not null
    ) and (visibility = 'shared_summary' or owner_user_id = (select auth.uid()))
      and exists (
        select 1 from public.memory_scopes s
        where s.id = memory_nodes.scope_id
          and (s.kind <> 'community' or exists (
            select 1 from public.profiles p where p.id = (select auth.uid()) and p.community_opt_in = true
          ))
      )
  );
create policy "nodes: write own" on public.memory_nodes for insert to authenticated
  with check (
    owner_user_id = (select auth.uid()) and exists (
      select 1 from public.scope_memberships m
      where m.scope_id = memory_nodes.scope_id and m.user_id = (select auth.uid()) and m.accepted_at is not null
        and (visibility = 'private' or m.role = 'owner')
    ) and exists (
      select 1 from public.memory_scopes s where s.id = memory_nodes.scope_id
        and (s.kind <> 'community' or exists (
          select 1 from public.profiles p where p.id = (select auth.uid()) and p.community_opt_in = true
        ))
    )
  );
create policy "nodes: update own" on public.memory_nodes for update to authenticated
  using (owner_user_id = (select auth.uid())) with check (
    owner_user_id = (select auth.uid()) and exists (
      select 1 from public.scope_memberships m
      where m.scope_id = memory_nodes.scope_id and m.user_id = (select auth.uid()) and m.accepted_at is not null
        and (visibility = 'private' or m.role = 'owner')
    ) and exists (
      select 1 from public.memory_scopes s where s.id = memory_nodes.scope_id
        and (s.kind <> 'community' or exists (
          select 1 from public.profiles p where p.id = (select auth.uid()) and p.community_opt_in = true
        ))
    )
  );
create policy "nodes: delete own" on public.memory_nodes for delete to authenticated
  using (owner_user_id = (select auth.uid()));

create policy "edges: read authorized scope" on public.memory_edges for select to authenticated
  using (exists (
    select 1 from public.scope_memberships m
    where m.scope_id = memory_edges.scope_id and m.user_id = (select auth.uid()) and m.accepted_at is not null
  ) and exists (
    select 1 from public.memory_nodes n
    where n.scope_id = memory_edges.scope_id and n.id = memory_edges.from_node_id
      and (n.visibility = 'shared_summary' or n.owner_user_id = (select auth.uid()))
  ) and exists (
    select 1 from public.memory_nodes n
    where n.scope_id = memory_edges.scope_id and n.id = memory_edges.to_node_id
      and (n.visibility = 'shared_summary' or n.owner_user_id = (select auth.uid()))
  ) and exists (
    select 1 from public.memory_scopes s where s.id = memory_edges.scope_id
      and (s.kind <> 'community' or exists (
        select 1 from public.profiles p where p.id = (select auth.uid()) and p.community_opt_in = true
      ))
  ));
create policy "edges: write own" on public.memory_edges for insert to authenticated
  with check (owner_user_id = (select auth.uid()) and exists (
    select 1 from public.scope_memberships m
    where m.scope_id = memory_edges.scope_id and m.user_id = (select auth.uid()) and m.accepted_at is not null
  ) and exists (
    select 1 from public.memory_nodes n
    where n.scope_id = memory_edges.scope_id and n.id = memory_edges.from_node_id
      and (n.visibility = 'shared_summary' or n.owner_user_id = (select auth.uid()))
  ) and exists (
    select 1 from public.memory_nodes n
    where n.scope_id = memory_edges.scope_id and n.id = memory_edges.to_node_id
      and (n.visibility = 'shared_summary' or n.owner_user_id = (select auth.uid()))
  ) and exists (
    select 1 from public.memory_scopes s where s.id = memory_edges.scope_id
      and (s.kind <> 'community' or exists (
        select 1 from public.profiles p where p.id = (select auth.uid()) and p.community_opt_in = true
      ))
  ));
create policy "edges: delete own" on public.memory_edges for delete to authenticated
  using (owner_user_id = (select auth.uid()));

create policy "messages: read own" on public.case_messages for select to authenticated using (owner_user_id = (select auth.uid()));
create policy "messages: create own" on public.case_messages for insert to authenticated
  with check (owner_user_id = (select auth.uid()) and exists (
    select 1 from public.investigation_cases c
    where c.id = case_id and c.scope_id = case_messages.scope_id and c.owner_user_id = (select auth.uid())
  ) and not exists (
    select 1 from unnest(case_messages.citation_node_ids) as cited(node_id)
    where not exists (
      select 1 from public.memory_nodes n
      where n.id = cited.node_id and n.scope_id = case_messages.scope_id
        and n.case_id = case_messages.case_id and n.owner_user_id = (select auth.uid())
    )
  ));

create policy "attachments: owner read" on public.case_attachments for select to authenticated
  using (owner_user_id = (select auth.uid()));
create policy "attachments: owner create" on public.case_attachments for insert to authenticated
  with check (owner_user_id = (select auth.uid()) and exists (
    select 1 from public.investigation_cases c
    where c.id = case_id and c.scope_id = case_attachments.scope_id and c.owner_user_id = (select auth.uid())
  ));

create policy "contacts: owner read" on public.trusted_contacts for select to authenticated
  using (owner_user_id = (select auth.uid()));
create policy "contacts: owner create" on public.trusted_contacts for insert to authenticated
  with check (owner_user_id = (select auth.uid()) and status = 'pending' and accepted_user_id is null and accepted_at is null);
create policy "contacts: owner delete" on public.trusted_contacts for delete to authenticated
  using (owner_user_id = (select auth.uid()));
create policy "invitations: owner create" on public.trusted_contact_invitations for insert to authenticated
  with check (owner_user_id = (select auth.uid()) and exists (
    select 1 from public.trusted_contacts c where c.id = contact_id
      and c.owner_user_id = (select auth.uid()) and lower(c.email) = lower(invited_email) and c.status = 'pending'
  ));

create policy "alerts: recipient read" on public.family_alerts for select to authenticated
  using (recipient_user_id = (select auth.uid()));
create policy "alerts: recipient marks read" on public.family_alerts for update to authenticated
  using (recipient_user_id = (select auth.uid()))
  with check (recipient_user_id = (select auth.uid()));

create or replace function public.accept_trusted_contact_invitation(
  p_token_hash text,
  p_accept_high_risk boolean,
  p_accept_reported_interactions boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  invite_row record;
  requester_email text;
  requester_email_confirmed_at timestamptz;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in before accepting this invitation.' using errcode = '28000';
  end if;

  select u.email, u.email_confirmed_at
  into requester_email, requester_email_confirmed_at
  from auth.users u where u.id = (select auth.uid());
  if requester_email is null or requester_email_confirmed_at is null then
    raise exception 'Confirm your email before accepting this invitation.' using errcode = '28000';
  end if;
  if p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'This invitation is invalid or has expired.' using errcode = '22023';
  end if;

  select i.id as invitation_id, i.contact_id, i.contact_display_name, i.owner_display_name
  into invite_row
  from public.trusted_contact_invitations i
  where i.token_hash = p_token_hash
    and lower(i.invited_email) = lower(requester_email)
    and i.status = 'pending' and i.expires_at > now()
  for update;

  if not found then
    raise exception 'This invitation is invalid or has expired.' using errcode = '22023';
  end if;

  update public.trusted_contacts
  set status = 'accepted', accepted_user_id = (select auth.uid()), accepted_at = now(),
      contact_consented_high_risk = p_accept_high_risk,
      contact_consented_reported_interactions = p_accept_reported_interactions
  where id = invite_row.contact_id and status = 'pending';

  if not found then
    raise exception 'This invitation has already been accepted or revoked.' using errcode = '22023';
  end if;

  update public.trusted_contact_invitations
  set status = 'accepted', accepted_at = now()
  where id = invite_row.invitation_id and status = 'pending';

  return jsonb_build_object(
    'contactDisplayName', invite_row.contact_display_name,
    'ownerDisplayName', invite_row.owner_display_name,
    'acceptedHighRisk', p_accept_high_risk,
    'acceptedReportedInteractions', p_accept_reported_interactions
  );
end;
$$;

revoke all on function public.accept_trusted_contact_invitation(text, boolean, boolean) from public, anon;
grant execute on function public.accept_trusted_contact_invitation(text, boolean, boolean) to authenticated;

create or replace function public.get_trusted_contact_invitation(p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  requester_email text;
  requester_email_confirmed_at timestamptz;
  invitation_details jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in before viewing this invitation.' using errcode = '28000';
  end if;

  select u.email, u.email_confirmed_at
  into requester_email, requester_email_confirmed_at
  from auth.users u where u.id = (select auth.uid());
  if requester_email is null or requester_email_confirmed_at is null then
    raise exception 'Confirm your email before viewing this invitation.' using errcode = '28000';
  end if;
  if p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$' then
    return null;
  end if;

  select jsonb_build_object(
    'contactDisplayName', i.contact_display_name,
    'ownerDisplayName', i.owner_display_name
  )
  into invitation_details
  from public.trusted_contact_invitations i
  where i.token_hash = p_token_hash
    and lower(i.invited_email) = lower(requester_email)
    and i.status = 'pending' and i.expires_at > now();

  return invitation_details;
end;
$$;

revoke all on function public.get_trusted_contact_invitation(text) from public, anon;
grant execute on function public.get_trusted_contact_invitation(text) to authenticated;

revoke all on public.semantic_context_cache from anon, authenticated;
grant select, insert, update, delete on public.semantic_context_cache to service_role;

create or replace function public.create_profile_and_user_scope()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  scope_id uuid;
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''))
  on conflict (id) do nothing;

  insert into public.memory_scopes (kind, owner_user_id, label)
  values ('user', new.id, 'Personal memory')
  returning id into scope_id;

  insert into public.scope_memberships (scope_id, user_id, role, accepted_at)
  values (scope_id, new.id, 'owner', now())
  on conflict (scope_id, user_id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created_isitreal
  after insert on auth.users
  for each row execute procedure public.create_profile_and_user_scope();

revoke all on function public.create_profile_and_user_scope() from public, anon, authenticated;

insert into public.profiles (id, display_name)
select u.id, coalesce(u.raw_user_meta_data ->> 'display_name', '')
from auth.users u
on conflict (id) do nothing;

insert into public.memory_scopes (kind, owner_user_id, label)
select 'user', u.id, 'Personal memory'
from auth.users u
where not exists (
  select 1 from public.memory_scopes s where s.owner_user_id = u.id and s.kind = 'user'
);

insert into public.scope_memberships (scope_id, user_id, role, accepted_at)
select s.id, s.owner_user_id, 'owner', now()
from public.memory_scopes s
where s.kind = 'user'
on conflict (scope_id, user_id) do nothing;

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at before update on public.profiles
  for each row execute procedure public.set_updated_at();
create trigger cases_set_updated_at before update on public.investigation_cases
  for each row execute procedure public.set_updated_at();

create or replace function public.search_scoped_memory(
  query_text text,
  query_embedding extensions.vector(1024),
  allowed_scope_ids uuid[],
  match_count integer default 8,
  rrf_k integer default 50
)
returns table (
  node_id uuid,
  scope_id uuid,
  case_id uuid,
  node_type text,
  label text,
  content text,
  properties jsonb,
  relevance double precision,
  created_at timestamptz
)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  with semantic_matches as (
    select n.id, row_number() over (order by n.embedding <=> query_embedding) as rank
    from public.memory_nodes n
    where query_embedding is not null
      and n.embedding is not null
      and n.scope_id = any(allowed_scope_ids)
      and n.valid_until is null
    order by n.embedding <=> query_embedding
    limit greatest(match_count * 4, 20)
  ),
  keyword_matches as (
    select n.id, row_number() over (
      order by ts_rank_cd(n.search_vector, plainto_tsquery('simple', query_text)) desc
    ) as rank
    from public.memory_nodes n
    where length(trim(coalesce(query_text, ''))) > 0
      and n.search_vector @@ plainto_tsquery('simple', query_text)
      and n.scope_id = any(allowed_scope_ids)
      and n.valid_until is null
    order by ts_rank_cd(n.search_vector, plainto_tsquery('simple', query_text)) desc
    limit greatest(match_count * 4, 20)
  ),
  ranked as (
    select id, sum(1.0 / (rrf_k + rank)) as relevance
    from (
      select id, rank from semantic_matches
      union all
      select id, rank from keyword_matches
    ) results
    group by id
  )
  select n.id, n.scope_id, n.case_id, n.node_type, n.label, n.content,
    n.properties, ranked.relevance, n.created_at
  from ranked
  join public.memory_nodes n on n.id = ranked.id
  order by ranked.relevance desc, n.created_at desc
  limit greatest(1, least(match_count, 30));
$$;

grant execute on function public.search_scoped_memory(text, extensions.vector, uuid[], integer, integer) to authenticated;
revoke all on function public.search_scoped_memory(text, extensions.vector, uuid[], integer, integer) from public, anon;

create or replace function public.match_semantic_context_cache(
  query_embedding extensions.vector(1024),
  query_intent text,
  query_knowledge_version text,
  similarity_threshold double precision default 0.96
)
returns table (id uuid, similarity double precision, expires_at timestamptz, query_terms text[], fact_ids text[])
language sql
stable
security invoker
set search_path = public, extensions
as $$
  select c.id, 1 - (c.embedding <=> query_embedding) as similarity, c.expires_at, c.query_terms, c.fact_ids
  from public.semantic_context_cache c
  where c.intent = query_intent
    and c.knowledge_version = query_knowledge_version
    and c.approved = true
    and c.expires_at > now()
    and 1 - (c.embedding <=> query_embedding) >= greatest(0.96, similarity_threshold)
  order by c.embedding <=> query_embedding
  limit 1;
$$;

revoke all on function public.match_semantic_context_cache(extensions.vector, text, text, double precision) from public, anon, authenticated;
grant execute on function public.match_semantic_context_cache(extensions.vector, text, text, double precision) to service_role;
