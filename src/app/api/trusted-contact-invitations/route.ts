import { randomUUID } from "node:crypto";
import { z } from "zod";

import { createInvitationToken } from "@/lib/trusted-contact-invitations";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { absoluteSiteUrl, siteConfig } from "@/lib/site-config";

export const runtime = "nodejs";

const invitationSchema = z.object({
  displayName: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(254),
  phone: z.string().trim().max(24).optional().default(""),
  alertHighRisk: z.boolean().default(false),
  alertReportedInteractions: z.boolean().default(false),
  shareContactEmail: z.boolean().default(false),
}).strict();

export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request)) return jsonError("CSRF_REJECTED", "This request could not be verified.", 403);
  let body: unknown;
  try { body = await request.json(); } catch { return jsonError("INVALID_BODY", "Send a valid invitation request.", 400); }
  const parsed = invitationSchema.safeParse(body);
  if (!parsed.success) return jsonError("VALIDATION_ERROR", "Check the contact details and alert settings.", 422);

  let supabase;
  try { supabase = await createSupabaseServerClient(); }
  catch { return jsonError("AUTH_UNAVAILABLE", "Contact invitations are temporarily unavailable.", 503); }
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return jsonError("UNAUTHENTICATED", "Sign in before inviting a trusted contact.", 401);

  const email = parsed.data.email.toLowerCase();
  if (user.email && user.email.toLowerCase() === email) {
    return jsonError("SELF_INVITE", "You cannot add your own account as a trusted contact.", 422);
  }
  let siteUrl: URL;
  try { siteUrl = new URL(process.env.NEXT_PUBLIC_SITE_URL?.trim() || siteConfig.url); }
  catch { return jsonError("SITE_URL_INVALID", "The portal address is not configured correctly.", 503); }
  if (process.env.NODE_ENV === "production" && siteUrl.protocol !== "https:") {
    return jsonError("SITE_URL_INVALID", "The production portal address must use HTTPS.", 503);
  }
  const token = createInvitationToken();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1_000).toISOString();
  const contactId = randomUUID();
  const { error: contactError } = await supabase.from("trusted_contacts").insert({
    id: contactId,
    owner_user_id: user.id,
    display_name: parsed.data.displayName,
    phone_e164: normalizePhone(parsed.data.phone),
    email,
    status: "pending",
    alert_high_risk: parsed.data.alertHighRisk,
    alert_reported_interactions: parsed.data.alertReportedInteractions,
    share_contact_email: parsed.data.shareContactEmail,
  });
  if (contactError) return jsonError("CONTACT_CREATE_FAILED", "That contact could not be added. Check whether they are already listed.", 409);

  const { data: profile } = await supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle();
  const { error: invitationError } = await supabase.from("trusted_contact_invitations").insert({
    contact_id: contactId,
    owner_user_id: user.id,
    invited_email: email,
    contact_display_name: parsed.data.displayName,
    owner_display_name: typeof profile?.display_name === "string" ? profile.display_name.slice(0, 80) : "",
    token_hash: token.tokenHash,
    expires_at: expiresAt,
  });
  if (invitationError) {
    await supabase.from("trusted_contacts").delete().eq("id", contactId).eq("owner_user_id", user.id);
    return jsonError("INVITATION_CREATE_FAILED", "The invitation could not be created. Please try again.", 503);
  }

  const inviteUrl = new URL(absoluteSiteUrl("/portal/accept-invitation"));
  inviteUrl.searchParams.set("token", token.token);
  return Response.json({ inviteUrl: inviteUrl.toString(), expiresAt }, { status: 201 });
}

function normalizePhone(value: string): string | null {
  const normalized = value.trim().replace(/[ ()-]/g, "");
  return /^\+[1-9]\d{7,14}$/.test(normalized) ? normalized : null;
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    const incoming = new URL(origin).origin;
    const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
    const proto = request.headers.get("x-forwarded-proto");
    const expected = host && proto ? `${proto.split(",")[0]?.trim()}://${host.split(",")[0]?.trim()}` : new URL(request.url).origin;
    return incoming === new URL(expected).origin;
  } catch { return false; }
}

function jsonError(code: string, message: string, status: number): Response {
  return Response.json({ error: { code, message } }, { status });
}
