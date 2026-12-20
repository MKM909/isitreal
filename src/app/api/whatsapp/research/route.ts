import { after } from "next/server";
import { z } from "zod";

import { sharedWebSearch } from "@/agent/shared-search";
import { createModelClient } from "@/agent/model-client";
import { researchQuestion } from "@/agent/research";
import { SafeWebFetcher } from "@/agent/web-fetch";
import { HttpBodyError, readJsonLimited } from "@/lib/http-body";
import { isValidServiceBearer, serviceApiError } from "@/lib/service-bearer";
import { WhatsAppChatMemory } from "@/memory/whatsapp-memory";
import { styleGuidanceFor } from "@/style/style-store";
import { describeSettings, ensureEnglish } from "@/whatsapp/conversation";

const requestSchema = z.object({
  chatId: z.string().trim().min(3).max(200),
  aliases: z.array(z.string().trim().min(3).max(200)).max(4).default([]),
  /** What the user asked to look up, made self-contained by the chat model. */
  question: z.string().trim().min(2).max(2_000),
  /** The user's own words, recorded in memory. */
  message: z.string().trim().min(1).max(8_000),
}).strict();

export const runtime = "nodejs";
export const maxDuration = 60;

/** Looks something up on the web for a WhatsApp user and answers with where it looked. */
export async function POST(request: Request): Promise<Response> {
  if (!isValidServiceBearer(request)) return serviceApiError("UNAUTHORIZED", "A valid service token is required.", 401);
  let body: unknown;
  try { body = await readJsonLimited(request, 12_000); }
  catch (caught) {
    const error = caught instanceof HttpBodyError ? caught : new HttpBodyError(400, "Send a valid JSON request.");
    return serviceApiError("INVALID_BODY", error.message, error.status);
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return serviceApiError("VALIDATION_ERROR", "Send chatId, question and message.", 422);

  let memory: WhatsAppChatMemory;
  try { memory = await WhatsAppChatMemory.open(parsed.data.chatId, parsed.data.aliases); }
  catch { return serviceApiError("MEMORY_UNAVAILABLE", "WhatsApp chat memory is not available.", 503); }

  try {
    const [context, style] = await Promise.all([
      memory.loadContext(parsed.data.question),
      styleGuidanceFor(parsed.data.message).catch(() => undefined),
    ]);
    const model = createModelClient({ timeoutMs: 30_000 });
    const result = await researchQuestion(
      { model, search: sharedWebSearch, fetcher: new SafeWebFetcher({ timeoutMs: 9_000 }) },
      parsed.data.question,
      {
        region: memory.account?.region || "Nigeria",
        language: memory.account?.language,
        style: style?.profile,
        settings: describeSettings(context.profile),
        conversation: context.turns.slice(-6).map((turn) => `${turn.role === "user" ? "User" : "You"}: ${turn.text}`).join("\n"),
      },
      request.signal,
    );
    result.answer = await ensureEnglish(model, result.answer, { profile: context.profile }, request.signal);
    const messages = result.answer.split(/^\s*-{3,}\s*$/m).map((part) => part.trim()).filter(Boolean).slice(0, 2);
    if (result.sources.length) {
      messages.push(`Where I looked:\n${result.sources.slice(0, 2).map((source) => `• ${source.title}\n${source.url}`).join("\n")}`);
    }
    // The user's message was already recorded by the turn route.
    after(() => memory.addTurns([
      { role: "assistant", text: `${result.answer.replace(/^\s*-{3,}\s*$/gm, "").trim()}${result.sources.length ? `\n(Sources: ${result.sources.map((source) => source.url).join(", ")})` : ""}` },
    ]).catch(() => undefined));
    return Response.json({ messages, sources: result.sources }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("WhatsApp research failed:", error instanceof Error ? `${error.name}: ${error.message}`.slice(0, 300) : "unknown error");
    return serviceApiError("RESEARCH_FAILED", "The search could not be completed.", 502);
  }
}
