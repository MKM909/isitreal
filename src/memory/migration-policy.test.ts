import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const migrationUrl = new URL("../../supabase/migrations/202612190001_initial_memory.sql", import.meta.url);
const invitationRepairUrl = new URL("../../supabase/migrations/202612190002_trusted_contact_invitation_security.sql", import.meta.url);

test("pending trusted contacts cannot be marked accepted by the account that invited them", async () => {
  const migration = await readFile(migrationUrl, "utf8");
  const grants = migration.match(/grant [^;]+ on public\.trusted_contacts to authenticated;/i)?.[0] ?? "";

  assert.match(grants, /select,\s*insert,\s*delete/i);
  assert.doesNotMatch(grants, /update/i);
});

test("case message citations are limited to nodes from that owner's case and scope", async () => {
  const migration = await readFile(migrationUrl, "utf8");
  const policy = migration.match(/create policy "messages: create own"[\s\S]*?\n  \)\);/)?.[0] ?? "";

  assert.match(policy, /unnest\(case_messages\.citation_node_ids\)/i);
  assert.match(policy, /n\.scope_id\s*=\s*case_messages\.scope_id/i);
  assert.match(policy, /n\.case_id\s*=\s*case_messages\.case_id/i);
  assert.match(policy, /n\.owner_user_id\s*=\s*\(select auth\.uid\(\)\)/i);
});

test("family alert rows cannot be inserted directly by authenticated clients", async () => {
  const migration = await readFile(migrationUrl, "utf8");
  const readGrant = migration.match(/grant select on public\.family_alerts to authenticated;/i)?.[0] ?? "";
  const updateGrant = migration.match(/grant update\s*\(read_at\) on public\.family_alerts to authenticated;/i)?.[0] ?? "";

  assert.ok(readGrant);
  assert.ok(updateGrant);
  assert.doesNotMatch(migration, /grant [^;]*insert[^;]* on public\.family_alerts to authenticated/i);
  assert.doesNotMatch(migration, /create policy "alerts: sender creates consented summary"/i);
});

test("invitation hashes and acceptance updates are inaccessible outside the token-bound RPCs", async () => {
  const migration = await readFile(migrationUrl, "utf8");
  const inviteGrant = migration.match(/grant [^;]+ on public\.trusted_contact_invitations to authenticated;/i)?.[0] ?? "";
  const contactGrant = migration.match(/grant [^;]+ on public\.trusted_contacts to authenticated;/i)?.[0] ?? "";
  const acceptFunction = migration.match(/create or replace function public\.accept_trusted_contact_invitation\([\s\S]*?\n\$\$;/i)?.[0] ?? "";
  const lookupFunction = migration.match(/create or replace function public\.get_trusted_contact_invitation\([\s\S]*?\n\$\$;/i)?.[0] ?? "";

  assert.match(inviteGrant, /insert/i);
  assert.doesNotMatch(inviteGrant, /select|update/i);
  assert.doesNotMatch(contactGrant, /update/i);
  assert.match(migration, /revoke all on public\.trusted_contact_invitations from anon, authenticated/i);
  assert.match(migration, /revoke all on public\.trusted_contacts from anon, authenticated/i);
  assert.doesNotMatch(migration, /grant update[^;]+on public\.trusted_contacts to authenticated/i);
  assert.doesNotMatch(migration, /grant [^;]*select[^;]*on public\.trusted_contact_invitations to authenticated/i);
  assert.doesNotMatch(migration, /create policy "invitations: owner or invitee read"|create policy "invitations: invitee accepts"|create policy "contacts: invitee accepts"/i);
  assert.match(acceptFunction, /security definer/i);
  assert.match(acceptFunction, /email_confirmed_at is null/i);
  assert.match(acceptFunction, /i\.token_hash\s*=\s*p_token_hash/i);
  assert.match(lookupFunction, /security definer/i);
  assert.match(lookupFunction, /email_confirmed_at is null/i);
  assert.match(lookupFunction, /i\.token_hash\s*=\s*p_token_hash/i);
});

test("invitation repair migration revokes the unsafe grants and direct-acceptance policies", async () => {
  const migration = await readFile(invitationRepairUrl, "utf8");
  const acceptFunction = migration.match(/create or replace function public\.accept_trusted_contact_invitation\([\s\S]*?\n\$\$;/i)?.[0] ?? "";
  const lookupFunction = migration.match(/create or replace function public\.get_trusted_contact_invitation\([\s\S]*?\n\$\$;/i)?.[0] ?? "";

  assert.match(migration, /revoke all on public\.trusted_contact_invitations from anon, authenticated/i);
  assert.match(migration, /revoke all on public\.trusted_contacts from anon, authenticated/i);
  assert.match(migration, /drop policy if exists "invitations: owner or invitee read"/i);
  assert.match(migration, /drop policy if exists "contacts: invitee accepts"/i);
  assert.match(acceptFunction, /security definer/i);
  assert.match(lookupFunction, /security definer/i);
});
