import { z } from "zod";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { hashInvitationToken } from "@/lib/trusted-contact-invitations";

export const runtime = "nodejs";

const acceptSchema = z.object({
  token: z.string().min(32).max(128),
  acceptHighRisk: z.boolean(),
  acceptReportedInteractions: z.boolean(),
}).strict();

export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request)) return jsonError("CSRF_REJECTED", "This request could not be verified.", 403);
  let body: unknown;
  try { body = await request.json(); } catch { return jsonError("INVALID_BODY", "The invitation details are invalid.", 400); }
  const parsed = acceptSchema.safeParse(body);
  if (!parsed.success) return jsonError("VALIDATION_ERROR", "The invitation details are invalid.", 422);

  let supabase;
  try { supabase = await createSupabaseServerClient(); }
  catch { return jsonError("AUTH_UNAVAILABLE", "Invitation acceptance is temporarily unavailable.", 503); }
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return jsonError("UNAUTHENTICATED", "Sign in with the email address that received this invitation.", 401);
  if (!user.email) return jsonError("EMAIL_REQUIRED", "Add an email address to your account before accepting this invitation.", 422);
  if (!user.email_confirmed_at) return jsonError("EMAIL_UNCONFIRMED", "Confirm your email before accepting this invitation.", 403);

  const { data, error } = await supabase.rpc("accept_trusted_contact_invitation", {
    p_token_hash: hashInvitationToken(parsed.data.token),
    p_accept_high_risk: parsed.data.acceptHighRisk,
    p_accept_reported_interactions: parsed.data.acceptReportedInteractions,
  });
  if (error || !data) {
    return jsonError("INVITATION_INVALID", "This invitation is invalid, expired, or for a different email address.", 422);
  }
  return Response.json({ accepted: true });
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
