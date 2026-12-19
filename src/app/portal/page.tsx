import Link from "next/link";
import { redirect } from "next/navigation";

import { signOut } from "./sign-in/actions";
import { deleteCase, markFamilyAlertRead, removeTrustedContact, revokeTrustedContactConsent, updatePreferences } from "./actions";
import { InvestigationComposer } from "@/components/portal/InvestigationComposer";
import { ProductQuestionBox } from "@/components/portal/ProductQuestionBox";
import { TrustedContactInvitationForm } from "@/components/portal/TrustedContactInvitationForm";
import { WhatsAppLinkCard } from "@/components/portal/WhatsAppLinkCard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { SupabaseMemoryStore } from "@/memory/supabase-store";
import { normalizePresentationPreferences } from "@/agent/personalization";

export const dynamic = "force-dynamic";

interface ProfileRow {
  display_name: string;
  language: string;
  region: string;
  explanation_detail: "brief" | "balanced" | "detailed";
  topics: string[];
  community_opt_in: boolean;
  alert_preferences: { highRiskFindings?: boolean; reportedInteractions?: boolean };
}

interface ContactRow {
  id: string;
  display_name: string;
  phone_e164: string | null;
  email: string | null;
  status: "pending" | "accepted" | "revoked";
  alert_high_risk: boolean;
  alert_reported_interactions: boolean;
  share_contact_email: boolean;
}

interface FamilyAlertRow {
  id: string;
  contact_id: string;
  monitor_display_name: string;
  event_type: "high_risk_finding" | "reported_interaction";
  summary: string;
  advice: string[];
  sources: Array<{ title?: string; url?: string; evidenceSummary?: string; checkedAt?: string }>;
  reported_action: string | null;
  contact_email: string | null;
  created_at: string;
  read_at: string | null;
}

export default async function PortalPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/portal/sign-in");
  const store = new SupabaseMemoryStore(supabase);

  const whatsappLinked = await createSupabaseAdminClient().from("whatsapp_identities").select("chat_hash", { count: "exact", head: true })
    .eq("linked_user_id", user.id).then((result) => (result.count ?? 0) > 0, () => false);
  const [profileResponse, contactResponse, alertsResponse] = await Promise.all([
    supabase.from("profiles").select("display_name,language,region,explanation_detail,topics,community_opt_in,alert_preferences").eq("id", user.id).maybeSingle(),
    supabase.from("trusted_contacts").select("id,display_name,phone_e164,email,status,alert_high_risk,alert_reported_interactions,share_contact_email").eq("owner_user_id", user.id).order("created_at", { ascending: false }),
    supabase.from("family_alerts").select("id,contact_id,monitor_display_name,event_type,summary,advice,sources,reported_action,contact_email,created_at,read_at").eq("recipient_user_id", user.id).order("created_at", { ascending: false }).limit(20),
  ]);
  const profile = (profileResponse.data as ProfileRow | null) ?? defaultProfile();
  const presentation = normalizePresentationPreferences(profile.language, profile.explanation_detail);
  const contacts = (contactResponse.data ?? []) as ContactRow[];
  const alerts = (alertsResponse.data ?? []) as FamilyAlertRow[];
  let cases: Awaited<ReturnType<typeof store.listCases>>["cases"] = [];
  let historyError = "";
  try {
    cases = (await store.listCases(user.id)).cases;
  } catch {
    historyError = "Case history is unavailable until the Supabase memory migration is applied.";
  }

  return (
    <div className="mx-auto w-full max-w-6xl flex-1 px-5 py-10 sm:px-8 sm:py-14">
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-800">Private portal</p>
          <h1 className="mt-2 text-4xl font-semibold tracking-tight text-black">Good to see you{profile.display_name ? `, ${profile.display_name}` : ""}.</h1>
          <p className="mt-3 text-neutral-600">Your cases and original submissions stay in your personal memory scope.</p>
        </div>
        <form action={signOut}><button type="submit" className="rounded-full border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50">Sign out</button></form>
      </div>

      {alerts.length > 0 && <section className="mt-8" aria-labelledby="family-alerts-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="family-alerts-heading" className="text-2xl font-semibold tracking-tight text-black">Family safety alerts</h2>
            <p className="mt-1 text-sm text-neutral-600">A trusted contact shared only the check summary, sources, advice, and anything the person reported doing.</p>
          </div>
          <span className="text-sm text-neutral-500">{alerts.filter((alert) => !alert.read_at).length} unread</span>
        </div>
        <ul className="mt-4 grid gap-3">
          {alerts.map((alert) => <li key={alert.id} className={`rounded-2xl border p-5 ${alert.read_at ? "border-neutral-200 bg-white" : "border-amber-300 bg-amber-50"}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-900">{alert.event_type === "reported_interaction" ? "Follow-up needed" : "High-risk check"}</p>
                <p className="mt-1 text-sm font-semibold text-neutral-900">About {alert.monitor_display_name || "your trusted contact"}</p>
              </div>
              <time className="text-xs text-neutral-500" dateTime={alert.created_at}>{new Date(alert.created_at).toLocaleString("en-NG")}</time>
            </div>
            <p className="mt-3 text-sm leading-6 text-neutral-800">{alert.summary}</p>
            {alert.reported_action && <p className="mt-2 text-sm text-neutral-700">Reported action: {alert.reported_action}.</p>}
            {alert.advice.length > 0 && <div id={`family-alert-advice-${alert.id}`} className="mt-3"><p className="text-sm font-semibold text-neutral-900">Advice given</p><ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-neutral-700">{alert.advice.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul></div>}
            {alert.sources.length > 0 && <div className="mt-3"><p className="text-sm font-semibold text-neutral-900">Sources checked</p><ul className="mt-1 space-y-1 text-sm">{alert.sources.slice(0, 6).map((source, index) => <li key={`${index}-${source.url}`}><a className="font-medium text-emerald-800 underline" href={source.url} target="_blank" rel="noreferrer noopener">{source.title || source.url}</a>{source.evidenceSummary && <p className="mt-0.5 text-xs leading-5 text-neutral-600">{source.evidenceSummary}</p>}</li>)}</ul></div>}
            <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-neutral-200 pt-3">
              {alert.event_type === "reported_interaction" && alert.advice.length > 0 && <a href={`#family-alert-advice-${alert.id}`} className="rounded-full border border-neutral-300 px-4 py-2 text-xs font-semibold text-neutral-700">Help {alert.monitor_display_name || "them"}</a>}
              {alert.contact_email ? <a href={`mailto:${alert.contact_email}?subject=${encodeURIComponent("Checking in after an Is It Real alert")}`} className="rounded-full bg-black px-4 py-2 text-xs font-semibold text-white">Contact {alert.monitor_display_name || "them"}</a> : <p className="text-xs text-neutral-500">The person did not share a contact email for this alert.</p>}
              <form action={revokeTrustedContactConsent}><input type="hidden" name="contactId" value={alert.contact_id} /><button type="submit" className="rounded-full px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50">Stop receiving alerts</button></form>
              {!alert.read_at && <form action={markFamilyAlertRead}><input type="hidden" name="alertId" value={alert.id} /><button type="submit" className="rounded-full border border-neutral-300 px-4 py-2 text-xs font-semibold text-neutral-700">Mark as read</button></form>}
            </div>
          </li>)}
        </ul>
      </section>}

      <section className="mt-9" aria-label="New investigation">
        <InvestigationComposer language={presentation.language} region={profile.region} />
      </section>

      <section className="mt-6" aria-label="General product questions">
        <ProductQuestionBox />
      </section>

      <section className="mt-12" aria-labelledby="cases-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="cases-heading" className="text-2xl font-semibold tracking-tight text-black">Your cases</h2>
            <p className="mt-1 text-sm text-neutral-600">Return to a result, continue the conversation, or delete it.</p>
          </div>
          <span className="text-sm text-neutral-500">{cases.length} recent {cases.length === 1 ? "case" : "cases"}</span>
        </div>
        {historyError && <p role="status" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{historyError}</p>}
        {!historyError && cases.length === 0 && <p className="mt-4 rounded-2xl border border-dashed border-neutral-300 p-6 text-sm text-neutral-600">Your saved investigations will appear here.</p>}
        <ul className="mt-4 grid gap-3">
          {cases.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-neutral-200 p-4 sm:px-5">
              <div className="min-w-0 flex-1">
                <Link href={`/portal/cases/${item.id}`} className="block truncate font-semibold text-black hover:text-emerald-800">{item.title}</Link>
                <p className="mt-1 text-xs text-neutral-500">{new Date(item.createdAt).toLocaleString("en-NG")} · {item.status.replaceAll("_", " ")}</p>
                {item.response?.summary && <p className="mt-2 line-clamp-2 text-sm leading-6 text-neutral-700">{item.response.summary}</p>}
              </div>
              <form action={deleteCase}>
                <input type="hidden" name="caseId" value={item.id} />
                <button type="submit" className="rounded-full px-3 py-2 text-sm text-red-700 hover:bg-red-50">Delete case</button>
              </form>
            </li>
          ))}
        </ul>
      </section>

      <div className="mt-12 grid gap-6 lg:grid-cols-2">
        <section className="rounded-3xl border border-neutral-200 p-5 sm:p-7" aria-labelledby="preferences-heading">
          <h2 id="preferences-heading" className="text-2xl font-semibold tracking-tight text-black">Personalize your checks</h2>
          <p className="mt-2 text-sm leading-6 text-neutral-600">These settings help tailor explanations. The agent does not infer sensitive profile facts.</p>
          <form action={updatePreferences} className="mt-5 space-y-4">
            <label className="block text-sm font-medium text-neutral-800">Name
              <input name="displayName" maxLength={80} defaultValue={profile.display_name} className="mt-1.5 w-full rounded-xl border border-neutral-300 px-3 py-2.5" />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium text-neutral-800">Response language
                <select name="language" defaultValue={presentation.language} className="mt-1.5 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5">
                  <option value="English">English</option><option value="Nigerian Pidgin">Nigerian Pidgin</option>
                </select>
              </label>
              <label className="block text-sm font-medium text-neutral-800">Region
                <input name="region" required maxLength={80} defaultValue={profile.region} className="mt-1.5 w-full rounded-xl border border-neutral-300 px-3 py-2.5" />
              </label>
            </div>
            <label className="block text-sm font-medium text-neutral-800">Explanation detail
              <select name="explanationDetail" defaultValue={profile.explanation_detail} className="mt-1.5 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5">
                <option value="brief">Brief</option><option value="balanced">Balanced</option><option value="detailed">Detailed</option>
              </select>
            </label>
            <label className="block text-sm font-medium text-neutral-800">Topics you care about
              <input name="topics" maxLength={600} defaultValue={profile.topics.join(", ")} placeholder="grants, banking, jobs" className="mt-1.5 w-full rounded-xl border border-neutral-300 px-3 py-2.5" />
            </label>
            <div className="space-y-3 border-t border-neutral-100 pt-4">
              <PreferenceCheckbox name="highRiskAlerts" checked={profile.alert_preferences?.highRiskFindings === true} label="Alert trusted contacts about high-risk findings when the contact has accepted." />
              <PreferenceCheckbox name="reportedInteractionAlerts" checked={profile.alert_preferences?.reportedInteractions === true} label="Send a follow-up alert when I report clicking or sharing information." />
              <PreferenceCheckbox name="communityOptIn" checked={profile.community_opt_in} label="Contribute minimized, source-backed signals to community scam patterns. I can turn this off later." />
            </div>
            <button type="submit" className="rounded-full bg-black px-5 py-3 text-sm font-semibold text-white hover:bg-neutral-800">Save preferences</button>
          </form>
        </section>

        <section className="rounded-3xl border border-neutral-200 p-5 sm:p-7" aria-labelledby="contacts-heading">
          <h2 id="contacts-heading" className="text-2xl font-semibold tracking-tight text-black">Trusted contacts</h2>
          <p className="mt-2 text-sm leading-6 text-neutral-600">Contacts start pending. Alerts require the contact to accept and you to choose event types. Alerts share a summary and advice, not your original message or screenshot.</p>
          <TrustedContactInvitationForm />
          <ul className="mt-5 divide-y divide-neutral-100">
            {contacts.map((contact) => (
              <li key={contact.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-neutral-900">{contact.display_name}</p>
                  <p className="truncate text-xs text-neutral-500">{contact.email} · {contact.status}</p>
                  <p className="mt-1 text-xs text-neutral-500">Requested: {[
                    ...(contact.alert_high_risk ? ["high-risk findings"] : []),
                    ...(contact.alert_reported_interactions ? ["reported interactions"] : []),
                  ].join(", ") || "no alert types"}{contact.share_contact_email ? " · contact email shared on alerts" : ""}</p>
                </div>
                <form action={removeTrustedContact}>
                  <input type="hidden" name="contactId" value={contact.id} />
                  <button type="submit" className="rounded-full px-3 py-2 text-sm text-red-700 hover:bg-red-50">Remove</button>
                </form>
              </li>
            ))}
          </ul>
          <p className="mt-4 rounded-xl bg-neutral-50 p-3 text-xs leading-5 text-neutral-600">Invitations are one-time links you send yourself. After acceptance, opted-in alerts appear in the contact’s portal. They also cover your WhatsApp checks once you link WhatsApp below.</p>
        </section>
        <section className="rounded-3xl border border-neutral-200 p-5 sm:p-7" aria-labelledby="whatsapp-link-heading">
          <h2 id="whatsapp-link-heading" className="text-2xl font-semibold tracking-tight text-black">WhatsApp</h2>
          <WhatsAppLinkCard linked={whatsappLinked} whatsappNumber={process.env.NEXT_PUBLIC_WHATSAPP_NUMBER} />
        </section>
      </div>
    </div>
  );
}

function PreferenceCheckbox({ name, checked, label }: { name: string; checked: boolean; label: string }) {
  return <label className="flex items-start gap-3 text-sm leading-5 text-neutral-700"><input type="checkbox" name={name} defaultChecked={checked} className="mt-1 accent-emerald-700" /><span>{label}</span></label>;
}

function defaultProfile(): ProfileRow {
  return {
    display_name: "",
    language: "English",
    region: "Nigeria",
    explanation_detail: "balanced",
    topics: [],
    community_opt_in: false,
    alert_preferences: {},
  };
}
