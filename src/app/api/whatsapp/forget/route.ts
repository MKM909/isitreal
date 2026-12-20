import { z } from "zod";

import { HttpBodyError, readJsonLimited } from "@/lib/http-body";
import { isValidServiceBearer, serviceApiError } from "@/lib/service-bearer";
import { ProactiveStore } from "@/memory/proactive-store";
import { WhatsAppChatMemory } from "@/memory/whatsapp-memory";

const requestSchema = z.object({ chatId: z.string().trim().min(3).max(200) }).strict();

export const runtime = "nodejs";

/** Deletes everything remembered for one WhatsApp chat (cascades through the graph tables). */
export async function POST(request: Request): Promise<Response> {
  if (!isValidServiceBearer(request)) return serviceApiError("UNAUTHORIZED", "A valid service token is required.", 401);
  let body: unknown;
  try { body = await readJsonLimited(request, 1_000); }
  catch (caught) {
    const error = caught instanceof HttpBodyError ? caught : new HttpBodyError(400, "Send a valid JSON request.");
    return serviceApiError("INVALID_BODY", error.message, error.status);
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return serviceApiError("VALIDATION_ERROR", "Send chatId.", 422);
  try {
    const memory = await WhatsAppChatMemory.open(parsed.data.chatId);
    // Remove external assets and scheduled messaging before deleting the identity. If cleanup
    // fails, keep the identity so the user can retry instead of leaving private files orphaned.
    const proactive = new ProactiveStore();
    // Before the proactive migration is applied there is nothing stored there to clean up.
    const unlessNotSetUp = (error: unknown) => { if (!(error instanceof Error && /whatsapp_proactive migration/.test(error.message))) throw error; };
    await proactive.deleteAllFiles(memory.userId).catch(unlessNotSetUp);
    await proactive.cancelFollowUps(parsed.data.chatId).catch(unlessNotSetUp);
    await proactive.removeAudience(parsed.data.chatId).catch(unlessNotSetUp);
    await memory.forget();
    return Response.json({ forgotten: true }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("WhatsApp memory deletion failed:", error instanceof Error ? error.message.slice(0, 200) : "unknown");
    return serviceApiError("FORGET_FAILED", "The WhatsApp memory could not be deleted.", 502);
  }
}
