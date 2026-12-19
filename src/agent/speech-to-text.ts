/**
 * Voice-note transcription with Groq's hosted Whisper. Same flow as the Forge harness's dictation:
 * whisper-large-v3-turbo, verbose_json at temperature 0, a short vocabulary prompt, one retry on a
 * rate limit (honouring Retry-After), then dropping segments Whisper itself marks as silence or
 * garbled, the classic "thank you" it invents from silence, and filler words.
 */
export const GROQ_TRANSCRIPTION_ENDPOINT = "https://api.groq.com/openai/v1/audio/transcriptions";
export const GROQ_TRANSCRIPTION_MODEL = "whisper-large-v3-turbo";
/** Groq's free tier accepts files up to 25 MB; a WhatsApp voice note is ~100 KB a minute. */
export const MAX_VOICE_NOTE_BYTES = 16 * 1024 * 1024;

// Words Whisper otherwise misspells in Nigerian scam and banking talk.
const VOCABULARY = [
  "naira", "₦", "BVN", "NIN", "OTP", "PIN", "CBN", "EFCC", "NDIC", "NERSI", "OPay", "Moniepoint", "PalmPay", "Kuda",
  "MTN", "Glo", "Airtel", "9mobile", "GTBank", "Access Bank", "First Bank", "UBA", "Zenith", "WhatsApp", "USSD",
];

export interface TranscriptionSegment { text: string; noSpeechProb: number; avgLogprob: number; compressionRatio: number }
export interface Transcription { text: string; language?: string; seconds?: number }

export class SpeechToTextError extends Error {
  constructor(message: string, readonly retryable = false) {
    super(message);
    this.name = "SpeechToTextError";
  }
}

export class GroqTranscriber {
  constructor(private readonly options: {
    apiKey?: string;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
    sleep?: (milliseconds: number) => Promise<void>;
  } = {}) {}

  isConfigured(): boolean {
    return Boolean((this.options.apiKey ?? process.env.GROQ_API_KEY)?.trim());
  }

  async transcribe(audio: Uint8Array, mimeType = "audio/ogg", signal?: AbortSignal): Promise<Transcription> {
    const apiKey = (this.options.apiKey ?? process.env.GROQ_API_KEY)?.trim();
    if (!apiKey) throw new SpeechToTextError("Voice notes need GROQ_API_KEY to be set.");
    if (audio.byteLength === 0) return { text: "" };
    if (audio.byteLength > MAX_VOICE_NOTE_BYTES) throw new SpeechToTextError("That voice note is too long to transcribe.");

    let retriedRateLimit = false;
    for (;;) {
      const form = new FormData();
      form.set("model", GROQ_TRANSCRIPTION_MODEL);
      form.set("response_format", "verbose_json");
      form.set("temperature", "0");
      form.set("prompt", `WhatsApp voice note from Nigeria, possibly about a scam, money or a bank. Terms: ${VOCABULARY.join(", ")}.`);
      form.set("file", new Blob([Uint8Array.from(audio)], { type: mimeType }), `voice-note.${extensionFor(mimeType)}`);
      let response: Response;
      try {
        const timeout = AbortSignal.timeout(this.options.timeoutMs ?? 30_000);
        response = await (this.options.fetchImpl ?? fetch)(GROQ_TRANSCRIPTION_ENDPOINT, {
          method: "POST",
          headers: { authorization: `Bearer ${apiKey}` },
          body: form,
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        });
      } catch (error) {
        if (signal?.aborted) throw error;
        throw new SpeechToTextError(error instanceof Error && error.name === "TimeoutError" ? "Transcription timed out." : "Could not reach Groq.", true);
      }
      if (response.status === 429 && !retriedRateLimit) {
        retriedRateLimit = true;
        await (this.options.sleep ?? sleep)(retryAfterMs(response.headers.get("retry-after")));
        continue;
      }
      if (response.status === 401) throw new SpeechToTextError("Groq rejected the API key.");
      if (response.status === 429) throw new SpeechToTextError("Groq is rate limited right now.", true);
      if (!response.ok) throw new SpeechToTextError(`Groq transcription failed (HTTP ${response.status}).`, response.status >= 500);
      let body: { text?: string; language?: string; duration?: number; segments?: Array<Record<string, unknown>> };
      try { body = await response.json() as typeof body; }
      catch { throw new SpeechToTextError("Groq returned an unreadable transcription."); }
      const segments: TranscriptionSegment[] = (body.segments ?? []).map((segment) => ({
        text: typeof segment.text === "string" ? segment.text : "",
        noSpeechProb: asNumber(segment.no_speech_prob),
        avgLogprob: asNumber(segment.avg_logprob),
        compressionRatio: asNumber(segment.compression_ratio),
      }));
      return {
        text: cleanupTranscript(filterTranscript(body.text ?? "", segments)),
        language: body.language,
        seconds: typeof body.duration === "number" ? body.duration : undefined,
      };
    }
  }
}

const MAX_NO_SPEECH_PROBABILITY = 0.6;
const MIN_AVERAGE_LOG_PROBABILITY = -1.0;
const MAX_COMPRESSION_RATIO = 2.4;
// What Whisper tends to "hear" in silence or background noise.
const SILENCE_HALLUCINATIONS = new Set(["thank you", "thanks for watching", "thank you for watching", "bye", "you", "subscribe"]);

/** Keeps only segments Whisper is confident contain speech (Forge's thresholds). */
export function filterTranscript(text: string, segments: TranscriptionSegment[]): string {
  const kept = segments.length === 0 ? text.trim() : segments
    .filter((segment) => !(segment.noSpeechProb > MAX_NO_SPEECH_PROBABILITY && segment.avgLogprob < MIN_AVERAGE_LOG_PROBABILITY)
      && segment.compressionRatio <= MAX_COMPRESSION_RATIO)
    .map((segment) => segment.text.trim())
    .filter(Boolean)
    .join(" ")
    .trim();
  return SILENCE_HALLUCINATIONS.has(kept.toLowerCase().replace(/[^\p{L}\s]/gu, "").trim()) ? "" : kept;
}

/** Removes filler words and tidies spacing and punctuation. */
export function cleanupTranscript(text: string): string {
  return text
    .replace(/\b(?:um+|uh+|er+|erm+|hmm+|mm+)\b[,.]?\s*/gi, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/([,;:])(?=[^\s\d])/g, "$1 ") // but never split numbers like 5,000
    .trim();
}

function extensionFor(mimeType: string): string {
  const type = mimeType.split(";")[0]!.trim().toLowerCase();
  return ({ "audio/ogg": "ogg", "audio/opus": "ogg", "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/aac": "m4a", "audio/wav": "wav", "audio/x-wav": "wav", "audio/webm": "webm", "audio/amr": "amr" } as Record<string, string>)[type] ?? "ogg";
}

function retryAfterMs(value: string | null): number {
  if (!value) return 1_000;
  const seconds = Number(value.trim());
  if (Number.isFinite(seconds)) return Math.min(10_000, Math.max(0, seconds * 1_000));
  const date = Date.parse(value);
  return Number.isNaN(date) ? 1_000 : Math.min(10_000, Math.max(0, date - Date.now()));
}

function asNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
