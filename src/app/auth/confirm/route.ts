import { NextResponse } from "next/server";
import { z } from "zod";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSafeNextPath } from "@/lib/trusted-contact-invitations";

export const runtime = "nodejs";

const confirmationSchema = z.object({
  token_hash: z.string().trim().min(1).max(512),
  type: z.enum(["email", "signup", "invite", "magiclink", "recovery", "email_change"]),
});

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const next = getSafeNextPath(url.searchParams.get("next"));
  const parsed = confirmationSchema.safeParse({
    token_hash: url.searchParams.get("token_hash"),
    type: url.searchParams.get("type"),
  });
  if (!parsed.success) return NextResponse.redirect(new URL(`/portal/sign-in?error=The%20confirmation%20link%20is%20invalid.&next=${encodeURIComponent(next)}`, url));

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp(parsed.data);
  if (error) return NextResponse.redirect(new URL(`/portal/sign-in?error=The%20confirmation%20link%20has%20expired.&next=${encodeURIComponent(next)}`, url));
  return NextResponse.redirect(new URL(next, url.origin));
}
