import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { CaseFollowUp } from "@/components/portal/CaseFollowUp";
import { InvestigationResultView } from "@/components/portal/InvestigationComposer";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { SupabaseMemoryStore } from "@/memory/supabase-store";
import type { CaseConversationMessage, SavedCaseSummary } from "@/memory/supabase-store";
import { deleteCase } from "../../actions";

export const dynamic = "force-dynamic";

export default async function CasePage({ params }: { params: Promise<{ caseId: string }> }) {
  const { caseId } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/portal/sign-in");
  const store = new SupabaseMemoryStore(supabase);
  let caseRecord: SavedCaseSummary | null = null;
  let messages: CaseConversationMessage[] = [];
  try {
    [caseRecord, messages] = await Promise.all([store.getCase(user.id, caseId), store.listMessages(user.id, caseId)]);
  } catch {
    notFound();
  }
  if (!caseRecord) notFound();

  return (
    <div className="mx-auto w-full max-w-5xl flex-1 px-5 py-10 sm:px-8 sm:py-14">
      <Link href="/portal" className="text-sm font-medium text-emerald-800 hover:text-emerald-950">← Your portal</Link>
      <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-neutral-500">Private case</p>
          <h1 className="mt-2 break-words text-3xl font-semibold tracking-tight text-black sm:text-4xl">{caseRecord.title}</h1>
          <p className="mt-2 text-sm text-neutral-500">Checked {caseRecord.lastCheckedAt ? new Date(caseRecord.lastCheckedAt).toLocaleString("en-NG") : "date unavailable"}</p>
        </div>
        <form action={deleteCase}><input type="hidden" name="caseId" value={caseRecord.id} /><button type="submit" className="rounded-full border border-red-200 px-4 py-2 text-sm font-medium text-red-800 hover:bg-red-50">Delete this case</button></form>
      </div>
      {caseRecord.response ? <div className="mt-6"><InvestigationResultView result={caseRecord.response} /></div> : <p className="mt-6 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">This case has no completed result yet.</p>}
      <div className="mt-7"><CaseFollowUp caseId={caseRecord.id} initialMessages={messages} /></div>
      <p className="mt-5 text-xs leading-5 text-neutral-500">This follow-up uses your case and personal memory scope. Other people's cases, family alerts, groups, and community records are not included.</p>
    </div>
  );
}
