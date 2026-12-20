import { z } from "zod";

import { parseServiceRequest } from "@/lib/service-route";
import { serviceApiError } from "@/lib/service-bearer";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { chatOwners } from "@/lib/whatsapp-chat-owners";
import { ProactiveStore } from "@/memory/proactive-store";
import { lagosHour, pickQuietCheckIns, type QuietChat } from "@/whatsapp/proactive";

const requestSchema = z.object({ jids: z.array(z.string().trim().min(5).max(200)).max(5_000) }).strict();

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Plans a friendly check-in for private chats that went quiet a day or two ago after a real
 * conversation. The usual check-in flow then writes it from memory (or skips it) and sends it.
 */
export async function POST(request: Request): Promise<Response> {
  const body = await parseServiceRequest(request, requestSchema, 400_000);
  if (body instanceof Response) return body;
  const owners = await chatOwners(body.jids.filter((jid) => !jid.endsWith("@g.us")));
  if (!owners) return serviceApiError("LOOKUP_FAILED", "Chats could not be matched.", 502);
  const db = createSupabaseAdminClient();
  const since = new Date(Date.now() - 14 * 24 * 60 * 60_000).toISOString();
  const chats: QuietChat[] = [];
  const users = [...owners.keys()];
  for (let index = 0; index < users.length; index += 50) {
    const { data, error } = await db.from("memory_nodes").select("owner_user_id,properties,created_at")
      .in("owner_user_id", users.slice(index, index + 50)).eq("node_type", "conversation").is("case_id", null)
      .gte("created_at", since).order("created_at", { ascending: false }).limit(5_000);
    if (error) return serviceApiError("LOOKUP_FAILED", "Chats could not be checked.", 502);
    const byUser = new Map<string, Array<{ role: string; at: number }>>();
    for (const row of data ?? []) {
      const properties = (row.properties ?? {}) as { role?: string; source?: string };
      if (properties.source === "group") continue;
      const list = byUser.get(String(row.owner_user_id)) ?? [];
      list.push({ role: properties.role === "assistant" ? "assistant" : "user", at: Date.parse(String(row.created_at)) });
      byUser.set(String(row.owner_user_id), list);
    }
    for (const [userId, turns] of byUser) chats.push({ ownerId: userId, jid: owners.get(userId)!, turns });
  }
  const jids = chats.map((chat) => chat.jid);
  const { data: history } = jids.length
    ? await db.from("whatsapp_followups").select("jid,status,topic,sent_at,created_at").in("jid", jids).gte("created_at", since).limit(5_000)
    : { data: [] };
  const picked = pickQuietCheckIns(chats, (history ?? []).map((row) => ({
    jid: String(row.jid), status: String(row.status), topic: String(row.topic), sentAt: row.sent_at ? Date.parse(String(row.sent_at)) : null, createdAt: Date.parse(String(row.created_at)),
  })));
  const store = new ProactiveStore();
  let planned = 0;
  for (const chat of picked.slice(0, 20)) {
    const ok = await store.scheduleFollowUp(chat.ownerId, chat.jid, { hours: 0, topic: chat.topic }).catch(() => false);
    if (ok) planned += 1;
  }
  // Sunday evening: a short "your week ahead" for people with reminders coming up.
  const lagosDay = new Date(Date.now() + 3_600_000).getUTCDay();
  if (lagosDay === 0 && lagosHour() >= 17 && lagosHour() < 21) {
    for (const chat of await store.chatsWithReminders(new Date(Date.now() + 7 * 86_400_000)).catch(() => [])) {
      if (await store.planDigest(chat.ownerId, chat.jid).catch(() => false)) planned += 1;
    }
  }
  return Response.json({ planned }, { headers: { "cache-control": "no-store" } });
}
