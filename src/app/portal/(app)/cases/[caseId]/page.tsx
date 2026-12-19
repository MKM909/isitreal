import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Trash2 } from "lucide-react";

import { getPortalContext } from "../../data";
import { deleteCase } from "@/app/portal/actions";
import { ConfirmAction } from "@/components/portal/ActionControls";
import { CaseFollowUp } from "@/components/portal/CaseFollowUp";
import { InvestigationResultView } from "@/components/portal/InvestigationComposer";
import { PageContainer } from "@/components/portal/PageHeader";
import { CaseStatusBadge } from "@/components/portal/StatusBadge";
import { formatFull } from "@/lib/format-date";
import { SupabaseMemoryStore, type CaseConversationMessage, type SavedCaseSummary } from "@/memory/supabase-store";

export const dynamic = "force-dynamic";

export default async function CasePage({ params }: { params: Promise<{ caseId: string }> }) {
  const { caseId } = await params;
  const { supabase, user } = await getPortalContext();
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
    <PageContainer className="space-y-6">
      <div className="space-y-4">
        <Link href="/portal/cases" className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground">
          <ChevronLeft className="size-4" /> All cases
        </Link>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-2">
            <h1 className="break-words text-2xl leading-tight tracking-tight sm:text-3xl" style={{ fontFamily: "var(--font-lora), Georgia, serif" }}>{caseRecord.title}</h1>
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <CaseStatusBadge status={caseRecord.status} />
              <span>Checked {formatFull(caseRecord.lastCheckedAt ?? caseRecord.createdAt)}</span>
            </div>
          </div>
          <ConfirmAction
            action={deleteCase.bind(null, caseRecord.id)}
            redirectTo="/portal/cases"
            title="Delete this case?"
            description="The result, any screenshot and the follow-up conversation will be deleted. This can’t be undone."
            confirmLabel="Delete case"
            pendingLabel="Deleting…"
            variant="outline"
            size="default"
            className="h-9 shrink-0 text-destructive hover:text-destructive"
            aria-label="Delete this case"
          >
            <Trash2 /> <span className="hidden sm:inline">Delete</span>
          </ConfirmAction>
        </div>
      </div>

      {caseRecord.response
        ? <InvestigationResultView result={caseRecord.response} />
        : <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">This case doesn’t have a finished result yet.</p>}

      <CaseFollowUp caseId={caseRecord.id} initialMessages={messages} />
    </PageContainer>
  );
}
