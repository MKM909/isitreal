import Link from "next/link";
import { ChevronRight, FolderClock, Trash2 } from "lucide-react";

import { deleteCase } from "@/app/portal/actions";
import { ConfirmAction } from "@/components/portal/ActionControls";
import { CaseStatusBadge } from "@/components/portal/StatusBadge";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import type { SavedCaseSummary } from "@/memory/supabase-store";
import { formatWhen } from "@/lib/format-date";

export function CaseList({ cases, emptyHint }: { cases: SavedCaseSummary[]; emptyHint?: string }) {
  if (cases.length === 0) {
    return (
      <Empty className="rounded-2xl border border-dashed bg-card py-12">
        <EmptyHeader>
          <EmptyMedia variant="icon"><FolderClock /></EmptyMedia>
          <EmptyTitle>No cases yet</EmptyTitle>
          <EmptyDescription>{emptyHint ?? "Every check you run is saved here, so you can come back to it or ask follow-up questions."}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
      {cases.map((item) => (
        <li key={item.id} className="group relative flex items-start gap-2 p-1 transition-colors hover:bg-muted/50">
          <Link href={`/portal/cases/${item.id}`} className="flex min-w-0 flex-1 items-start gap-3 rounded-xl p-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:p-3.5">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <p className="min-w-0 truncate text-sm font-medium text-foreground sm:text-[15px]">{item.title}</p>
                <CaseStatusBadge status={item.status} />
              </div>
              {item.response?.summary && <p className="mt-1 line-clamp-2 text-sm leading-6 text-muted-foreground">{item.response.summary}</p>}
              <p className="mt-1.5 text-xs text-muted-foreground">{formatWhen(item.createdAt)}</p>
            </div>
            <ChevronRight className="mt-1 hidden size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 sm:block" />
          </Link>
          <div className="shrink-0 pr-1 pt-2.5 sm:pt-3">
            <ConfirmAction
              action={deleteCase.bind(null, item.id)}
              title="Delete this case?"
              description="The result, any screenshot and the follow-up conversation will be deleted. This can’t be undone."
              confirmLabel="Delete case"
              pendingLabel="Deleting…"
              size="icon"
              aria-label={`Delete case: ${item.title}`}
              className="text-muted-foreground hover:text-destructive"
            >
              <Trash2 />
            </ConfirmAction>
          </div>
        </li>
      ))}
    </ul>
  );
}
