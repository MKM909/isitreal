import { z } from "zod";

import { parseServiceRequest } from "@/lib/service-route";
import { serviceApiError } from "@/lib/service-bearer";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { chatOwners } from "@/lib/whatsapp-chat-owners";

const requestSchema = z.object({ jids: z.array(z.string().trim().min(5).max(200)).max(5_000) }).strict();

export const runtime = "nodejs";

/**
 * Private chats whose last message (from the last day) is theirs, with no reply from Ava after it:
 * she was cut off (restart, crash, error) and owes them an answer.
 */
export async function POST(request: Request): Promise<Response> {
  const body = await parseServiceRequest(request, requestSchema, 400_000);
  if (body instanceof Response) return body;
  const owners = await chatOwners(body.jids.filter((jid) => !jid.endsWith("@g.us")));
  if (!owners) return serviceApiError("LOOKUP_FAILED", "Chats could not be matched.", 502);
  const db = createSupabaseAdminClient();
  const since = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
  const settled = Date.now() - 2 * 60_000;
  const owed: Array<{ jid: string; at: string; text: string }> = [];
  const users = [...owners.keys()];
  for (let index = 0; index < users.length; index += 100) {
    const { data, error } = await db.from("memory_nodes").select("owner_user_id,properties,created_at,content")
      .in("owner_user_id", users.slice(index, index + 100)).eq("node_type", "conversation").is("case_id", null)
      .gte("created_at", since).order("created_at", { ascending: false }).limit(2_000);
    if (error) return serviceApiError("LOOKUP_FAILED", "Chats could not be checked.", 502);
    const latest = new Map<string, { role?: string; source?: string; at: string; text: string }>();
    for (const row of data ?? []) {
      const properties = (row.properties ?? {}) as { role?: string; source?: string };
      if (properties.source === "group" || latest.has(String(row.owner_user_id))) continue;
      latest.set(String(row.owner_user_id), { role: properties.role, at: String(row.created_at), text: String(row.content ?? "").slice(0, 4_000) });
    }
    for (const [userId, last] of latest) {
      if (last.role === "user" && Date.parse(last.at) < settled) owed.push({ jid: owners.get(userId)!, at: last.at, text: last.text });
    }
  }
  return Response.json({ chats: owed }, { headers: { "cache-control": "no-store" } });
}
