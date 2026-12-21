import Link from "next/link";
import { Trash2, Users } from "lucide-react";

import { getPortalContext } from "../data";
import { removeTrustedContact } from "@/app/portal/actions";
import { ConfirmAction } from "@/components/portal/ActionControls";
import { PageContainer, PageHeader } from "@/components/portal/PageHeader";
import { ToneBadge } from "@/components/portal/StatusBadge";
import { TrustedContactInvitationForm } from "@/components/portal/TrustedContactInvitationForm";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

export const dynamic = "force-dynamic";

interface ContactRow {
  id: string;
  display_name: string;
  email: string | null;
  status: "pending" | "accepted" | "revoked";
  alert_high_risk: boolean;
  alert_reported_interactions: boolean;
  share_contact_email: boolean;
}

const statusTone = { pending: ["warn", "Invite sent"], accepted: ["good", "Active"], revoked: ["neutral", "Stopped"] } as const;

export default async function ContactsPage() {
  const { supabase, user, profile } = await getPortalContext();
  const { data, error } = await supabase.from("trusted_contacts")
    .select("id,display_name,email,status,alert_high_risk,alert_reported_interactions,share_contact_email")
    .eq("owner_user_id", user.id).order("created_at", { ascending: false });
  const contacts = (data ?? []) as ContactRow[];
  const alertsOff = !profile.alert_preferences?.highRiskFindings && !profile.alert_preferences?.reportedInteractions;

  return (
    <PageContainer className="space-y-8">
      <PageHeader
        title="Trusted contacts"
        description="Pick people who should hear about it if a message you check turns out risky. They get a summary and advice, never your original message or screenshot."
      />

      {alertsOff && contacts.some((contact) => contact.status === "accepted") && (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Alerts are switched off in your <Link href="/portal/settings" className="font-medium underline">settings</Link>, so your contacts won’t hear anything yet.
        </p>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight">Your contacts</h2>
        {error && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Contacts couldn’t load right now.</p>}
        {!error && contacts.length === 0 && (
          <Empty className="rounded-2xl border border-dashed bg-card py-12">
            <EmptyHeader>
              <EmptyMedia variant="icon"><Users /></EmptyMedia>
              <EmptyTitle>No trusted contacts yet</EmptyTitle>
              <EmptyDescription>Invite someone below. A child, a parent, anyone who’d want to know if you’re about to be scammed.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
        {contacts.length > 0 && (
          <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
            {contacts.map((contact) => {
              const [tone, label] = statusTone[contact.status] ?? ["neutral", contact.status];
              const types = [contact.alert_high_risk && "high-risk results", contact.alert_reported_interactions && "reported clicks or payments"].filter(Boolean).join(" and ");
              return (
                <li key={contact.id} className="flex items-start gap-3 p-4">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold uppercase text-muted-foreground">{contact.display_name.slice(0, 1)}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-medium">{contact.display_name}</p>
                      <ToneBadge tone={tone}>{label}</ToneBadge>
                    </div>
                    {contact.email && <p className="truncate text-xs text-muted-foreground">{contact.email}</p>}
                    <p className="mt-1 text-xs text-muted-foreground">{types ? `Told about ${types}` : "No alert types chosen"}{contact.share_contact_email ? " · can see your email" : ""}</p>
                  </div>
                  <ConfirmAction
                    action={removeTrustedContact.bind(null, contact.id)}
                    title={`Remove ${contact.display_name}?`}
                    description={contact.status === "pending" ? "Their invitation link will stop working." : "They’ll stop getting alerts about your checks straight away."}
                    confirmLabel="Remove"
                    pendingLabel="Removing…"
                    size="icon"
                    aria-label={`Remove ${contact.display_name}`}
                    className="shrink-0 text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 />
                  </ConfirmAction>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Card>
        <CardHeader className="px-4 sm:px-6">
          <CardTitle className="text-base">Invite someone</CardTitle>
          <CardDescription>You’ll get a one-time link to send them. Alerts start only after they accept.</CardDescription>
        </CardHeader>
        <CardContent className="px-4 sm:px-6">
          <TrustedContactInvitationForm />
        </CardContent>
      </Card>
    </PageContainer>
  );
}
