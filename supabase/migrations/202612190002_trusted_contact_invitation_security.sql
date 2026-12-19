-- Apply this only if 202612190001_initial_memory.sql was already run before
-- the invitation RPC hardening. It is safe to re-run.

revoke all on public.trusted_contact_invitations from anon, authenticated;
revoke update (status, accepted_at) on public.trusted_contact_invitations from authenticated;
grant insert on public.trusted_contact_invitations to authenticated;

revoke all on public.trusted_contacts from anon, authenticated;
revoke update (status, accepted_user_id, accepted_at, contact_consented_high_risk, contact_consented_reported_interactions)
  on public.trusted_contacts from authenticated;
grant select, insert, delete on public.trusted_contacts to authenticated;

drop policy if exists "invitations: owner or invitee read" on public.trusted_contact_invitations;
drop policy if exists "invitations: invitee accepts" on public.trusted_contact_invitations;
drop policy if exists "contacts: invitation recipient read" on public.trusted_contacts;
drop policy if exists "contacts: invitee accepts" on public.trusted_contacts;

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
