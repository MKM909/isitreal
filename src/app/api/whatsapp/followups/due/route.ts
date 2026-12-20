import { z } from "zod";

import { createModelClient } from "@/agent/model-client";
import { parseServiceRequest } from "@/lib/service-route";
import { serviceApiError } from "@/lib/service-bearer";
import { ProactiveStore } from "@/memory/proactive-store";
import { WhatsAppChatMemory } from "@/memory/whatsapp-memory";
import { describeSettings, ensureEnglish } from "@/whatsapp/conversation";
import { decodeReminder, DIGEST_TOPIC, digestMessage, isQuietHours, reminderMessage } from "@/whatsapp/proactive";

const requestSchema = z.object({ limit: z.number().int().min(1).max(10).default(5) }).strict();

export const runtime = "nodejs";
export const maxDuration = 60;

const SYSTEM_PROMPT = `You are "Is It Real?", a WhatsApp friend who helps people in Nigeria avoid scams. You are messaging FIRST, unprompted, to check in on something they told you about earlier, the way a caring friend would.
Write a short, natural check-in about the topic given, using the conversation for context: 1-2 short WhatsApp messages, plain casual English (or the language their settings choose), no customer-service phrases ("just checking in to see how I can help"), no flattery, at most one emoji. Ask one simple question.
In a group, talk to the group, not one person, and keep it to one message.
If the conversation shows it is already sorted, they said not to follow up, or a check-in would be odd now, write only: SKIP
Put a line containing only --- between messages.`;

/** Due check-ins, written for each chat from its memory. The bot sends them and reports back. */
export async function POST(request: Request): Promise<Response> {
  const data = await parseServiceRequest(request, requestSchema, 1_000);
  if (data instanceof Response) return data;
  const store = new ProactiveStore();
  try {
    await store.releaseStuck();
    // At night only reminders they asked for go out; check-ins wait for the day.
    const due = await store.claimDue(data.limit, new Date(), { remindersOnly: isQuietHours() });
    const model = createModelClient({ timeoutMs: 30_000 });
    const items: Array<{ id: string; jid: string; isGroup: boolean; messages: string[] }> = [];
    for (const followUp of due) {
      const reminder = decodeReminder(followUp.topic);
      if (reminder) {
        items.push({ id: followUp.id, jid: followUp.jid, isGroup: followUp.isGroup, messages: [reminderMessage(reminder.text)] });
        continue;
      }
      if (followUp.topic === DIGEST_TOPIC) {
        const [upcoming, files] = await Promise.all([
          store.upcomingReminders(followUp.jid, new Date(Date.now() + 7 * 86_400_000)).catch(() => []),
          store.listFiles(followUp.ownerId, 100).catch(() => []),
        ]);
        const text = digestMessage(upcoming, files.length);
        if (text) items.push({ id: followUp.id, jid: followUp.jid, isGroup: followUp.isGroup, messages: [text] });
        else await store.finishFollowUp(followUp.id, "skipped");
        continue;
      }
      try {
        const memory = await WhatsAppChatMemory.open(followUp.jid);
        const context = await memory.loadContext(followUp.topic);
        const raw = (await model.generateText({
          purpose: "whatsapp_followup",
          systemPrompt: SYSTEM_PROMPT,
          userPrompt: [
            describeSettings(context.profile, { group: followUp.isGroup }),
            `What to check on (you planned this on ${followUp.createdAt.slice(0, 10)}): ${followUp.topic}`,
            `Things they told you: ${context.facts.join("; ") || "nothing yet"}`,
            `Recent conversation (oldest first):\n${context.turns.slice(-12).map((turn) => `${turn.role === "user" ? "Them" : "You"} (${turn.at.slice(0, 16).replace("T", " ")}): ${turn.text}`).join("\n") || "(none)"}`,
            `Where: ${followUp.isGroup ? "a WhatsApp group" : "their private chat with you"}`,
          ].filter(Boolean).join("\n\n"),
          maxTokens: 1_000,
          temperature: 0.6,
        })).trim();
        if (!raw || /^SKIP\b/i.test(raw)) {
          await store.finishFollowUp(followUp.id, "skipped");
          continue;
        }
        const text = await ensureEnglish(model, raw, context);
        const messages = text.split(/^\s*-{3,}\s*$/m).map((part) => part.trim()).filter(Boolean).slice(0, followUp.isGroup ? 1 : 2);
        items.push({ id: followUp.id, jid: followUp.jid, isGroup: followUp.isGroup, messages });
      } catch (error) {
        console.error("A follow-up could not be written:", error instanceof Error ? error.message.slice(0, 200) : "unknown");
        await store.finishFollowUp(followUp.id, "failed");
      }
    }
    return Response.json({ items }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("Follow-ups failed:", error instanceof Error ? error.message.slice(0, 200) : "unknown");
    return serviceApiError("FOLLOWUPS_UNAVAILABLE", "Follow-ups are not available.", 503);
  }
}
