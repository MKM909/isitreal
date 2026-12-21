import Link from "next/link";
import { redirect } from "next/navigation";
import { createHash } from "node:crypto";

import { TrustedContactAcceptance } from "@/components/portal/TrustedContactAcceptance";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSafeNextPath } from "@/lib/trusted-contact-invitations";
import { sitePath } from "@/lib/site-config";

export const dynamic = "force-dynamic";

export default async function AcceptTrustedContactInvitationPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  if (!token || token.length < 32 || token.length > 128) return <InvitationError message="This invitation link is incomplete or invalid." />;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  const next = getSafeNextPath(`/portal/accept-invitation?token=${encodeURIComponent(token)}`);
  if (!user) redirect(sitePath(`/portal/sign-in?next=${encodeURIComponent(next)}`));
  if (!user.email) return <InvitationError message="Sign in with the email address that received this invitation." />;

  const tokenHash = createHash("sha256").update(token).digest("hex");
  const { data: invitation, error } = await supabase.rpc("get_trusted_contact_invitation", { p_token_hash: tokenHash });
  if (error || !invitation || typeof invitation !== "object") {
    return <InvitationError message="This invitation is expired, already used, or requires a confirmed account using the invited email." />;
  }
  const details = invitation as {
    contactDisplayName?: unknown;
    ownerDisplayName?: unknown;
    alertHighRisk?: unknown;
    alertReportedInteractions?: unknown;
  };

  return <TrustedContactAcceptance
    token={token}
    ownerName={typeof details.ownerDisplayName === "string" ? details.ownerDisplayName : ""}
    contactName={typeof details.contactDisplayName === "string" ? details.contactDisplayName : ""}
    acceptHighRisk={details.alertHighRisk === true}
    acceptReportedInteractions={details.alertReportedInteractions === true}
  />;
}

function InvitationError({ message }: { message: string }) {
  return <section className="mx-auto w-full max-w-lg flex-1 px-5 py-16">
    <h1 className="text-3xl font-semibold tracking-tight text-black">Invitation unavailable</h1>
    <p className="mt-3 text-neutral-600">{message}</p>
    <Link href="/portal" className="mt-6 inline-block rounded-full bg-black px-5 py-3 text-sm font-semibold text-white">Go to portal</Link>
  </section>;
}
