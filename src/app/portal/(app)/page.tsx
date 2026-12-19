import Link from "next/link";
import { ArrowRight, Link2 } from "lucide-react";

import { getPortalContext } from "./data";
import { CaseList } from "@/components/portal/CaseList";
import { InvestigationComposer } from "@/components/portal/InvestigationComposer";
import { PageContainer, PageHeader } from "@/components/portal/PageHeader";
import { buttonVariants } from "@/components/ui/button";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { cn } from "@/lib/utils";
import { SupabaseMemoryStore, type SavedCaseSummary } from "@/memory/supabase-store";

export const dynamic = "force-dynamic";

export default async function PortalHomePage() {
  const { supabase, user, profile, presentation } = await getPortalContext();

  const [cases, whatsappLinked] = await Promise.all([
    new SupabaseMemoryStore(supabase).listCases(user.id).then((result) => result.cases, () => null as SavedCaseSummary[] | null),
    createSupabaseAdminClient().from("whatsapp_identities").select("chat_hash", { count: "exact", head: true })
      .eq("linked_user_id", user.id).then((result) => (result.count ?? 0) > 0, () => true),
  ]);
  const firstName = profile.display_name.trim().split(/\s+/)[0];

  return (
    <PageContainer className="space-y-10">
      <section className="space-y-5">
        <PageHeader
          title={firstName ? `What should Ava check, ${firstName}?` : "What should Ava check?"}
          description="Paste a message, claim or link, or add a screenshot. Ava checks it against official sites and trusted news, then saves the result to your cases."
        />
        <InvestigationComposer language={presentation.language} region={profile.region} />
      </section>

      {!whatsappLinked && (
        <section className="flex flex-col gap-4 rounded-2xl border bg-card p-4 sm:flex-row sm:items-center sm:p-5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"><Link2 className="size-5" /></span>
          <div className="flex-1">
            <p className="text-sm font-medium">Link your WhatsApp chat with Ava</p>
            <p className="text-sm text-muted-foreground">Your WhatsApp checks then show up here and use your settings.</p>
          </div>
          <Link href="/portal/settings#whatsapp" className={cn(buttonVariants({ variant: "outline" }), "h-10 rounded-full px-4")}>Link WhatsApp <ArrowRight /></Link>
        </section>
      )}

      <section className="space-y-4">
        <div className="flex items-end justify-between gap-3">
          <h2 className="text-lg font-semibold tracking-tight">Recent cases</h2>
          {cases && cases.length > 3 && (
            <Link href="/portal/cases" className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground">
              View all {cases.length} <ArrowRight className="size-4" />
            </Link>
          )}
        </div>
        {cases === null
          ? <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your case history couldn’t load right now. New checks still work.</p>
          : <CaseList cases={cases.slice(0, 3)} emptyHint="Your first check will show up here. Try pasting a message someone forwarded you." />}
      </section>
    </PageContainer>
  );
}
