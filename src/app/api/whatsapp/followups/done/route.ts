import { z } from "zod";

import { parseServiceRequest } from "@/lib/service-route";
import { ProactiveStore } from "@/memory/proactive-store";
import { WhatsAppChatMemory } from "@/memory/whatsapp-memory";
import { decodeReminder, nextReminderAt } from "@/whatsapp/proactive";

const requestSchema = z.object({
  id: z.string().uuid(),
  jid: z.string().trim().min(3).max(200),
  sent: z.boolean(),
  messages: z.array(z.string().max(2_000)).max(3).default([]),
}).strict();

export const runtime = "nodejs";

/** Records a check-in the bot sent, into the chat's memory, so a reply to it has context. */
export async function POST(request: Request): Promise<Response> {
  const data = await parseServiceRequest(request, requestSchema, 10_000);
  if (data instanceof Response) return data;
  const store = new ProactiveStore();
  const row = await store.followUpById(data.id).catch(() => null);
  await store.finishFollowUp(data.id, data.sent ? "sent" : "failed", data.messages.join("\n"));
  // A repeating reminder (bills, subscriptions) books its next date once this one has gone out.
  const reminder = row ? decodeReminder(row.topic) : null;
  const next = reminder && data.sent ? nextReminderAt(new Date(row!.dueAt), reminder.repeat) : null;
  if (next && row) await store.scheduleReminder(row.ownerId, row.jid, { at: next, repeat: reminder!.repeat, text: reminder!.text }).catch(() => undefined);
  if (data.sent && data.messages.length) {
    const memory = await WhatsAppChatMemory.open(data.jid).catch(() => null);
    await memory?.addTurns([{ role: "assistant", text: `${reminder ? "(You sent the reminder they asked for)" : "(You checked in on them unprompted)"} ${data.messages.join("\n")}` }]).catch(() => undefined);
  }
  return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
}
