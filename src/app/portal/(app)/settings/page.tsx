import { getPortalContext } from "../data";
import { PageContainer, PageHeader } from "@/components/portal/PageHeader";
import { PreferencesForm } from "@/components/portal/PreferencesForm";
import { SignOutButton } from "@/components/portal/SignOutButton";
import { WhatsAppLinkCard } from "@/components/portal/WhatsAppLinkCard";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const { user, profile, presentation } = await getPortalContext();
  const whatsappLinked = await createSupabaseAdminClient().from("whatsapp_identities").select("chat_hash", { count: "exact", head: true })
    .eq("linked_user_id", user.id).then((result) => (result.count ?? 0) > 0, () => false);

  return (
    <PageContainer className="space-y-6">
      <PageHeader title="Settings" description="How Ava talks to you, and who hears about risky results." />

      <Card>
        <CardHeader className="px-4 sm:px-6">
          <CardTitle className="text-base">Your checks</CardTitle>
          <CardDescription>Ava never guesses sensitive things about you. It only uses what you set here.</CardDescription>
        </CardHeader>
        <CardContent className="px-4 sm:px-6">
          <PreferencesForm
            initial={{
              displayName: profile.display_name,
              language: presentation.language,
              region: profile.region,
              explanationDetail: profile.explanation_detail,
              topics: profile.topics.join(", "),
              highRiskAlerts: profile.alert_preferences?.highRiskFindings === true,
              reportedInteractionAlerts: profile.alert_preferences?.reportedInteractions === true,
              communityOptIn: profile.community_opt_in,
            }}
          />
        </CardContent>
      </Card>

      <Card id="whatsapp" className="scroll-mt-20">
        <CardHeader className="px-4 sm:px-6">
          <CardTitle className="text-base">WhatsApp</CardTitle>
        </CardHeader>
        <CardContent className="px-4 sm:px-6">
          <WhatsAppLinkCard linked={whatsappLinked} whatsappNumber={process.env.NEXT_PUBLIC_WHATSAPP_NUMBER} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="px-4 sm:px-6">
          <CardTitle className="text-base">Account</CardTitle>
          <CardDescription>Signed in as {user.email}</CardDescription>
        </CardHeader>
        <CardContent className="px-4 sm:px-6">
          <SignOutButton />
        </CardContent>
      </Card>
    </PageContainer>
  );
}
