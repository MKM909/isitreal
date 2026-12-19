import { z } from "zod";

import { HttpBodyError, readJsonLimited } from "@/lib/http-body";
import { isValidServiceBearer, serviceApiError } from "@/lib/service-bearer";
import { WhatsAppChatMemory } from "@/memory/whatsapp-memory";

const requestSchema = z.object({
  personId: z.string().trim().min(3).max(200),
  aliases: z.array(z.string().trim().min(3).max(200)).max(4).default([]),
  group: z.string().trim().min(1).max(120),
  note: z.string().trim().min(1).max(4_000),
}).strict();

export const runtime = "nodejs";

/**
 * Saves a person's own exchange with the bot in a group into their private memory, so they can
 * follow it up in a DM. Only what this person asked and what the bot told them is copied.
 */
export async function POST(request: Request): Promise<Response> {
  if (!isValidServiceBearer(request)) return serviceApiError("UNAUTHORIZED", "A valid service token is required.", 401);
  let body: unknown;
  try { body = await readJsonLimited(request, 10_000); }
  catch (caught) {
    const error = caught instanceof HttpBodyError ? caught : new HttpBodyError(400, "Send a valid JSON request.");
    return serviceApiError("INVALID_BODY", error.message, error.status);
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return serviceApiError("VALIDATION_ERROR", "Send personId, group and note.", 422);
  try {
    const memory = await WhatsAppChatMemory.open(parsed.data.personId, parsed.data.aliases);
    await memory.addGroupNote(parsed.data.note, parsed.data.group);
    return Response.json({ saved: true }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("WhatsApp person note failed:", error instanceof Error ? error.message : "unknown");
    return serviceApiError("SAVE_FAILED", "The note could not be saved.", 502);
  }
}
