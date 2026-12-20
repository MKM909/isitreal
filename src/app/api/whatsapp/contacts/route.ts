import { z } from "zod";

import { serviceApiError } from "@/lib/service-bearer";
import { parseServiceRequest } from "@/lib/service-route";
import { WhatsAppChatMemory } from "@/memory/whatsapp-memory";

const base = {
  chatId: z.string().trim().min(3).max(200).refine((id) => !id.endsWith("@g.us"), "Private chats only."),
  aliases: z.array(z.string().trim().min(3).max(200)).max(4).default([]),
};
const requestSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("save"), ...base, contacts: z.array(z.object({ name: z.string().trim().min(1).max(80), phone: z.string().regex(/^\d{8,15}$/) })).min(1).max(10) }).strict(),
  z.object({ op: z.literal("find"), ...base, query: z.string().trim().max(120).default("") }).strict(),
]);

export const runtime = "nodejs";

/** A person's own saved contacts: save the cards they share, or find one by name. */
export async function POST(request: Request): Promise<Response> {
  const data = await parseServiceRequest(request, requestSchema, 6_000);
  if (data instanceof Response) return data;
  try {
    const memory = await WhatsAppChatMemory.open(data.chatId, data.aliases);
    if (data.op === "find") return Response.json({ contacts: await memory.findContacts(data.query) }, { headers: { "cache-control": "no-store" } });
    const saved: string[] = [];
    for (const contact of data.contacts) if (await memory.saveContact(contact.name, contact.phone)) saved.push(contact.name);
    return Response.json({ saved }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("Contacts failed:", error instanceof Error ? error.message.slice(0, 200) : "unknown");
    return serviceApiError("CONTACTS_FAILED", "Contacts are not available right now.", 502);
  }
}
