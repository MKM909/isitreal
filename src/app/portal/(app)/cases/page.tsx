import { getPortalContext } from "../data";
import { CaseList } from "@/components/portal/CaseList";
import { PageContainer, PageHeader } from "@/components/portal/PageHeader";
import { SupabaseMemoryStore, type SavedCaseSummary } from "@/memory/supabase-store";

export const dynamic = "force-dynamic";

export default async function CasesPage() {
  const { supabase, user } = await getPortalContext();
  const cases = await new SupabaseMemoryStore(supabase).listCases(user.id).then((result) => result.cases, () => null as SavedCaseSummary[] | null);

  return (
    <PageContainer className="space-y-6">
      <PageHeader
        title="Your cases"
        description="Every check you’ve run, from the portal and your linked WhatsApp chat. Open one to see the sources or ask a follow-up."
      />
      {cases === null
        ? <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your case history couldn’t load right now. Try again in a moment.</p>
        : <CaseList cases={cases} />}
    </PageContainer>
  );
}
