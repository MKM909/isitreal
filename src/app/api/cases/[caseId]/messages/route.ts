import { isModelConfigured } from "@/agent/model-client";
import { z } from "zod";

import { answerCaseFollowUp } from "@/agent/follow-up";
import { HttpBodyError, readJsonLimited } from "@/lib/http-body";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { SupabaseMemoryStore } from "@/memory/supabase-store";
import { notifyTrustedContacts } from "@/agent/trusted-contact-alerts";
import { normalizePresentationPreferences } from "@/agent/personalization";

const requestSchema = z.object({
  message: z.string().trim().min(1).max(2_000),
  reportedAction: z.enum(["none", "clicked_link", "entered_personal_info", "shared_code", "paid_money"]).default("none"),
}).strict();

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request, context: { params: Promise<{ caseId: string }> }): Promise<Response> {
  if (!isSameOriginMutation(request)) return apiError("CSRF_REJECTED", "This request could not be verified.", 403);
  const { caseId } = await context.params;
  if (!z.string().uuid().safeParse(caseId).success) return apiError("NOT_FOUND", "That case was not found.", 404);

  let supabase;
  try { supabase = await createSupabaseServerClient(); }
  catch { return apiError("MEMORY_UNAVAILABLE", "Account and case storage is not configured.", 503); }
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return apiError("UNAUTHENTICATED", "Sign in before continuing a case.", 401);
  const { data: profile } = await supabase.from("profiles")
    .select("language,explanation_detail")
    .eq("id", user.id)
    .maybeSingle();
  const presentation = normalizePresentationPreferences(profile?.language, profile?.explanation_detail);

  let body: unknown;
  try { body = await readJsonLimited(request, 4_000); }
  catch (caught) {
    const error = caught instanceof HttpBodyError ? caught : new HttpBodyError(400, "Send a valid JSON request.");
    return apiError(error.status === 413 ? "PAYLOAD_TOO_LARGE" : "INVALID_BODY", error.message, error.status);
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return apiError("VALIDATION_ERROR", "Enter a follow-up under 2,000 characters.", 422);

  const store = new SupabaseMemoryStore(supabase);
  let caseRecord;
  try { caseRecord = await store.getCase(user.id, caseId); }
  catch { return apiError("MEMORY_UNAVAILABLE", "The case could not be loaded.", 503); }
  if (!caseRecord) return apiError("NOT_FOUND", "That case was not found.", 404);

  if (asksForCurrentInformation(parsed.data.message)) {
    return Response.json({
      answer: "This case contains checks from its recorded date. I haven’t rechecked current sources in this reply. Start a new investigation with the claim or link to get an up-to-date check.",
      citationNodeIds: [],
      sources: [],
      freshnessNotice: true,
    });
  }
  if (!isModelConfigured()) return apiError("MODEL_UNAVAILABLE", "The follow-up service is not configured.", 503);

  try {
    const result = await answerCaseFollowUp(user.id, caseId, parsed.data.message, caseRecord, store, request.signal, presentation);
    let familyAlertsCreated = 0;
    if (parsed.data.reportedAction !== "none" && caseRecord.response) {
      familyAlertsCreated = await notifyTrustedContacts(
        supabase,
        user.id,
        user.email,
        parsed.data.reportedAction,
        { ...caseRecord.response, advice: [result.answer] },
        { includeHighRiskFinding: false },
      );
    }
    return Response.json({ ...result, familyAlertsCreated }, { headers: { "cache-control": "no-store" } });
  } catch {
    return apiError("FOLLOW_UP_FAILED", "The follow-up could not be answered and saved. Please try again.", 503);
  }
}

function asksForCurrentInformation(value: string): boolean {
  return /\b(latest|today|this week|right now|at the moment|currently|what(?:'s| is) new|has anything changed|still (?:true|available|active|open)|is it still|update me|recent update|apply now|deadline|registration|currently open|available now)\b/i.test(value);
}

function isSameOriginMutation(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
    const proto = request.headers.get("x-forwarded-proto");
    const expected = host && proto ? `${proto.split(",")[0]?.trim()}://${host.split(",")[0]?.trim()}` : new URL(request.url).origin;
    return new URL(origin).origin === new URL(expected).origin;
  } catch { return false; }
}

function apiError(code: string, message: string, status: number): Response {
  return Response.json({ error: { code, message } }, { status, headers: { "cache-control": "no-store" } });
}
