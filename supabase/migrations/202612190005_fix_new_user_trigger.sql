-- The trigger's local variable `scope_id` collided with the
-- scope_memberships.scope_id column in ON CONFLICT, so every sign-up failed
-- with "column reference scope_id is ambiguous".
create or replace function public.create_profile_and_user_scope()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_scope_id uuid;
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''))
  on conflict (id) do nothing;

  insert into public.memory_scopes (kind, owner_user_id, label)
  values ('user', new.id, 'Personal memory')
  returning id into new_scope_id;

  insert into public.scope_memberships (scope_id, user_id, role, accepted_at)
  values (new_scope_id, new.id, 'owner', now())
  on conflict (scope_id, user_id) do nothing;
  return new;
end;
$$;

revoke all on function public.create_profile_and_user_scope() from public, anon, authenticated;
