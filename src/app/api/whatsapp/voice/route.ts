import { z } from "zod";

import { GroqTranscriber, MAX_VOICE_NOTE_BYTES, SpeechToTextError } from "@/agent/speech-to-text";
import { HttpBodyError, readJsonLimited } from "@/lib/http-body";
import { isValidServiceBearer, serviceApiError } from "@/lib/service-bearer";

const requestSchema = z.object({
  audioBase64: z.string().min(16).max(Math.ceil(MAX_VOICE_NOTE_BYTES * 1.4)),
  mimeType: z.string().trim().max(80).regex(/^audio\/[\w.+-]+(?:;.*)?$/i).default("audio/ogg"),
}).strict();

export const runtime = "nodejs";
export const maxDuration = 60;

/** Transcribes a voice note the WhatsApp bot received. The audio is not stored. */
export async function POST(request: Request): Promise<Response> {
  if (!isValidServiceBearer(request)) return serviceApiError("UNAUTHORIZED", "A valid service token is required.", 401);
  const transcriber = new GroqTranscriber();
  if (!transcriber.isConfigured()) return serviceApiError("VOICE_UNAVAILABLE", "Voice notes are not set up on this server.", 503);
  let body: unknown;
  try { body = await readJsonLimited(request, Math.ceil(MAX_VOICE_NOTE_BYTES * 1.4) + 1_000); }
  catch (caught) {
    const error = caught instanceof HttpBodyError ? caught : new HttpBodyError(400, "Send a valid JSON request.");
    return serviceApiError(error.status === 413 ? "VOICE_NOTE_TOO_LARGE" : "INVALID_BODY", error.message, error.status);
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return serviceApiError("VALIDATION_ERROR", "Send audioBase64 and an audio mimeType.", 422);
  const audio = new Uint8Array(Buffer.from(parsed.data.audioBase64, "base64"));
  if (audio.byteLength > MAX_VOICE_NOTE_BYTES) return serviceApiError("VOICE_NOTE_TOO_LARGE", "That voice note is too long.", 413);

  try {
    const result = await transcriber.transcribe(audio, parsed.data.mimeType, request.signal);
    return Response.json(result, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("WhatsApp voice note transcription failed:", error instanceof Error ? error.message.slice(0, 200) : "unknown");
    const retryable = error instanceof SpeechToTextError && error.retryable;
    return serviceApiError("TRANSCRIPTION_FAILED", "The voice note could not be transcribed.", retryable ? 503 : 502);
  }
}
