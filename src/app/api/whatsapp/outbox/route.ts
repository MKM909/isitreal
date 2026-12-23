import { z } from "zod";

import { createModelClient } from "@/agent/model-client";
import { parseServiceRequest } from "@/lib/service-route";
import { serviceApiError } from "@/lib/service-bearer";
import { chatOwners } from "@/lib/whatsapp-chat-owners";
import { WhatsAppChatMemory } from "@/memory/whatsapp-memory";
import { composeOneOffMessage } from "@/whatsapp/conversation";

const requestSchema = z.object({
  /** The memory owner of the one chat this message is for: the only chat it can go to. */
  ownerUserId: z.string().uuid().optional(),
  /** Or the exact private chat (someone who may be new to Ava, e.g. a message lost in an outage). */
  chatJid: z.string().regex(/^\d{6,20}@(?:lid|s\.whatsapp\.net)$/).optional(),
  brief: z.string().trim().min(20).max(1_500),
  /** Text Ava's model already wrote and the team approved word for word; sent as it is. */
  text: z.string().trim().min(20).max(700).optional(),
  /** Chats the bot can currently see; the server picks the one that belongs to ownerUserId. */
  jids: z.array(z.string().trim().min(5).max(200)).min(1).max(5_000),
}).strict();

export const runtime = "nodejs";

/**
 * A queued one-off message (e.g. an apology after a fix): resolves which chat it is for from its
 * owner id, has Ava's model write it from the brief, records it in that chat's memory, and returns
 * the chat and text for the bot to send. Exactly one chat, or nothing.
 */
export async function POST(request: Request): Promise<Response> {
  const body = await parseServiceRequest(request, requestSchema, 400_000);
  if (body instanceof Response) return body;
  let jid: string | undefined;
  if (body.chatJid) jid = body.chatJid;
  else if (body.ownerUserId) {
    const owners = await chatOwners(body.jids);
    if (!owners) return serviceApiError("LOOKUP_FAILED", "Chats could not be matched.", 502);
    jid = owners.get(body.ownerUserId);
  }
  if (!jid) return serviceApiError("NOT_FOUND", "That chat isn't one the bot can see right now.", 404);
  try {
    const memory = await WhatsAppChatMemory.open(jid);
    const context = await memory.loadContext(body.brief);
    const text = body.text ?? await composeOneOffMessage(createModelClient({ timeoutMs: 40_000 }), context, body.brief, { group: jid.endsWith("@g.us") });
    await memory.addTurns([{ role: "assistant", text: `(You sent this on your own) ${text}` }]);
    return Response.json({ jid, text }, { headers: { "cache-control": "no-store" } });
  } catch {
    return serviceApiError("COMPOSE_FAILED", "The message could not be written.", 502);
  }
}
