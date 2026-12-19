import { BellRing, ExternalLink, Mail } from "lucide-react";

import { getPortalContext } from "../data";
import { markFamilyAlertRead, revokeTrustedContactConsent } from "@/app/portal/actions";
import { ActionButton, ConfirmAction } from "@/components/portal/ActionControls";
import { PageContainer, PageHeader } from "@/components/portal/PageHeader";
import { ToneBadge } from "@/components/portal/StatusBadge";
import { buttonVariants } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { formatWhen } from "@/lib/format-date";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

interface FamilyAlertRow {
  id: string;
  contact_id: string;
  monitor_display_name: string;
  event_type: "high_risk_finding" | "reported_interaction";
  summary: string;
  advice: string[];
  sources: Array<{ title?: string; url?: string; evidenceSummary?: string }>;
  reported_action: string | null;
  contact_email: string | null;
  created_at: string;
  read_at: string | null;
}

export default async function AlertsPage() {
  const { supabase, user } = await getPortalContext();
  const { data, error } = await supabase.from("family_alerts")
    .select("id,contact_id,monitor_display_name,event_type,summary,advice,sources,reported_action,contact_email,created_at,read_at")
    .eq("recipient_user_id", user.id).order("created_at", { ascending: false }).limit(50);
  const alerts = (data ?? []) as FamilyAlertRow[];
  const unread = alerts.filter((alert) => !alert.read_at).length;

  return (
    <PageContainer className="space-y-6">
      <PageHeader
        title="Family alerts"
        description="When someone who trusts you gets a risky result, you see the summary, sources and advice here. Never their original message or screenshot."
        action={unread > 0 ? <ToneBadge tone="warn">{unread} unread</ToneBadge> : undefined}
      />

      {error && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Alerts couldn’t load right now. Try again in a moment.</p>}

      {!error && alerts.length === 0 && (
        <Empty className="rounded-2xl border border-dashed bg-card py-14">
          <EmptyHeader>
            <EmptyMedia variant="icon"><BellRing /></EmptyMedia>
            <EmptyTitle>No alerts</EmptyTitle>
            <EmptyDescription>When a family member adds you as a trusted contact and you accept, their high-risk results show up here.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}

      <ul className="space-y-3">
        {alerts.map((alert) => {
          const name = alert.monitor_display_name || "Your family member";
          return (
            <li key={alert.id} className={cn("rounded-2xl border bg-card p-4 sm:p-5", !alert.read_at && "border-amber-300 ring-3 ring-amber-100")}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <ToneBadge tone={alert.event_type === "reported_interaction" ? "bad" : "warn"}>
                      {alert.event_type === "reported_interaction" ? "Needs your help" : "High-risk result"}
                    </ToneBadge>
                    {!alert.read_at && <span className="size-2 rounded-full bg-amber-500" aria-label="Unread" />}
                  </div>
                  <p className="text-sm font-medium">About {name}</p>
                </div>
                <time className="text-xs text-muted-foreground" dateTime={alert.created_at}>{formatWhen(alert.created_at)}</time>
              </div>

              <p className="mt-3 text-[15px] leading-7">{alert.summary}</p>
              {alert.reported_action && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-900">They said they {alert.reported_action.replaceAll("_", " ")}.</p>}

              {alert.advice.length > 0 && (
                <div className="mt-4">
                  <p className="text-sm font-semibold">Advice Ava gave</p>
                  <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm leading-6 text-muted-foreground">{alert.advice.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul>
                </div>
              )}
              {alert.sources.length > 0 && (
                <div className="mt-4">
                  <p className="text-sm font-semibold">Sources checked</p>
                  <ul className="mt-1.5 space-y-1 text-sm">
                    {alert.sources.slice(0, 6).map((source, index) => (
                      <li key={`${index}-${source.url}`}>
                        <a className="inline-flex items-center gap-1 font-medium text-emerald-800 underline decoration-emerald-300 underline-offset-2" href={source.url} target="_blank" rel="noreferrer noopener">{source.title || source.url} <ExternalLink className="size-3" /></a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-4">
                {alert.contact_email && (
                  <a href={`mailto:${alert.contact_email}?subject=${encodeURIComponent("Checking in after an Is It Real alert")}`} className={cn(buttonVariants({ size: "sm" }), "h-9 rounded-full px-4")}>
                    <Mail /> Contact {name.split(" ")[0]}
                  </a>
                )}
                {!alert.read_at && <ActionButton action={markFamilyAlertRead.bind(null, alert.id)} pendingLabel="Saving…" className="h-9 rounded-full px-4">Mark as read</ActionButton>}
                <ConfirmAction
                  action={revokeTrustedContactConsent.bind(null, alert.contact_id)}
                  title={`Stop alerts about ${name}?`}
                  description={`You’ll stop being ${name}’s trusted contact. They can invite you again later.`}
                  confirmLabel="Stop alerts"
                  pendingLabel="Stopping…"
                  className="ml-auto h-9 text-muted-foreground hover:text-destructive"
                >
                  Stop these alerts
                </ConfirmAction>
              </div>
            </li>
          );
        })}
      </ul>
    </PageContainer>
  );
}
