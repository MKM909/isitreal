import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { sitePath } from "@/lib/site-config";

import { PortalShell } from "@/components/portal/PortalShell";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function PortalAppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(sitePath("/portal/sign-in"));

  const [cookieStore, profile, unread] = await Promise.all([
    cookies(),
    supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle(),
    supabase.from("family_alerts").select("id", { count: "exact", head: true }).eq("recipient_user_id", user.id).is("read_at", null),
  ]);

  return (
    <PortalShell
      user={{ name: (profile.data?.display_name as string | undefined) ?? "", email: user.email ?? "" }}
      unreadAlerts={unread.count ?? 0}
      defaultOpen={cookieStore.get("sidebar_state")?.value !== "false"}
    >
      {children}
    </PortalShell>
  );
}
