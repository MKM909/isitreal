import assert from "node:assert/strict";
import test from "node:test";

import { cleanupTranscript, filterTranscript, GroqTranscriber, GROQ_TRANSCRIPTION_MODEL } from "./speech-to-text";
import { findAudioMessage } from "../whatsapp/message-utils";

test("sends the voice note to Groq Whisper and keeps only confident speech", async () => {
  let sent: FormData | undefined;
  const transcriber = new GroqTranscriber({
    apiKey: "test-key",
    fetchImpl: (async (_url: string | URL | Request, init?: RequestInit) => {
      sent = init?.body as FormData;
      assert.equal((init?.headers as Record<string, string>).authorization, "Bearer test-key");
      return Response.json({
        text: "Um, they said I won two million naira. Thank you.",
        language: "english",
        duration: 6.2,
        segments: [
          { text: " Um, they said I won two million naira.", no_speech_prob: 0.01, avg_logprob: -0.2, compression_ratio: 1.1 },
          { text: " Thank you.", no_speech_prob: 0.9, avg_logprob: -1.4, compression_ratio: 1 },
        ],
      });
    }) as typeof fetch,
  });
  const result = await transcriber.transcribe(new Uint8Array([1, 2, 3]), "audio/ogg; codecs=opus");
  assert.equal(result.text, "they said I won two million naira.");
  assert.equal(result.seconds, 6.2);
  assert.equal(sent?.get("model"), GROQ_TRANSCRIPTION_MODEL);
  assert.equal(sent?.get("response_format"), "verbose_json");
  assert.equal((sent?.get("file") as File).name, "voice-note.ogg");
});

test("retries once on a rate limit, then gives up", async () => {
  let calls = 0;
  const transcriber = new GroqTranscriber({
    apiKey: "k",
    sleep: async () => undefined,
    fetchImpl: (async () => { calls += 1; return new Response("slow down", { status: 429, headers: { "retry-after": "1" } }); }) as typeof fetch,
  });
  await assert.rejects(transcriber.transcribe(new Uint8Array([1])), /rate limited/);
  assert.equal(calls, 2);
});

test("drops what Whisper invents from silence and tidies filler words", () => {
  assert.equal(filterTranscript("Thank you.", []), "");
  assert.equal(filterTranscript("", [{ text: "aaaa aaaa aaaa", noSpeechProb: 0, avgLogprob: -0.1, compressionRatio: 3.1 }]), "");
  assert.equal(cleanupTranscript("uh please , check   this link"), "please, check this link");
  assert.equal(cleanupTranscript("pay 5,000 naira,now"), "pay 5,000 naira, now");
});

test("finds voice notes inside WhatsApp message wrappers", () => {
  assert.deepEqual(findAudioMessage({ audioMessage: { mimetype: "audio/ogg; codecs=opus", seconds: 12, ptt: true } }), { mimeType: "audio/ogg; codecs=opus", seconds: 12, voiceNote: true, forwarded: false });
  assert.equal(findAudioMessage({ ephemeralMessage: { message: { audioMessage: { ptt: true } } } })?.voiceNote, true);
  assert.equal(findAudioMessage({ conversation: "hi" }), null);
});
