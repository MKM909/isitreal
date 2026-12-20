import { isPidgin } from "./pipeline";

/**
 * How one person texts Ava, learned from their own messages with plain counting (no model):
 * running averages that drift with them, so she gets more in tune the more they talk.
 * Private to that person; only this summary is kept, never their messages.
 */
export interface ToneProfile {
  /** Messages counted so far. */
  n: number;
  /** Shares from 0 to 1 (running averages). */
  pidgin: number;
  emoji: number;
  laugh: number;
  formal: number;
  /** Average words per message. */
  words: number;
  /** Times they laughed along after Ava was playful, and times they pushed back. */
  jokesLanded: number;
  jokesFlopped: number;
  /** They asked her to keep it serious (until they say otherwise). */
  noJokes: boolean;
}

const LAUGH = /(^|[^\p{L}])(lol+|lmao+|lmfao|haha+|hehe+|kmt|i'?m dead|dead 😂)(?![\p{L}])|😂|🤣|😆|😹|💀/iu;
const EMOJI = /\p{Extended_Pictographic}/u;
const FORMAL = /(^|[^\p{L}])(sir|ma|madam|kindly|please|good (morning|afternoon|evening|day)|thank you very much|regards)(?![\p{L}])/iu;
const PLAYFUL = /😂|😅|😌|🤣|😏|👀|😜/u;
const STOP_JOKES = /\b(not funny|be serious|stop (joking|playing)|i'?m (being )?serious|this is serious|no jokes?|don'?t joke)\b/i;
const START_JOKES = /\b(you'?re funny|you dey (make me )?laugh|you'?re so funny|joke more|be funny|you can joke)\b/i;

export function emptyTone(): ToneProfile {
  return { n: 0, pidgin: 0, emoji: 0, laugh: 0, formal: 0, words: 0, jokesLanded: 0, jokesFlopped: 0, noJokes: false };
}

/** Folds one of their messages into the profile. `lastReply` is Ava's message just before it. */
export function updateTone(previous: ToneProfile | null | undefined, message: string, lastReply?: string): ToneProfile {
  const tone = { ...emptyTone(), ...(previous ?? {}) };
  const text = message.replace(/^\[[^\]]*\]\s*/gm, "").trim();
  if (!text) return tone;
  // Early on each message counts a lot; later, a slow drift (1 in 25), so one odd day doesn't flip it.
  const weight = Math.max(1 / 25, 1 / (tone.n + 1));
  const mix = (current: number, value: number) => current + (value - current) * weight;
  const laughed = LAUGH.test(text);
  tone.pidgin = mix(tone.pidgin, isPidgin(text) ? 1 : 0);
  tone.emoji = mix(tone.emoji, EMOJI.test(text) ? 1 : 0);
  tone.laugh = mix(tone.laugh, laughed ? 1 : 0);
  tone.formal = mix(tone.formal, FORMAL.test(text) ? 1 : 0);
  tone.words = mix(tone.words, Math.min(80, text.split(/\s+/).length));
  tone.n = Math.min(10_000, tone.n + 1);
  if (lastReply && PLAYFUL.test(lastReply)) {
    if (laughed) tone.jokesLanded = Math.min(1_000, tone.jokesLanded + 1);
    else if (STOP_JOKES.test(text)) tone.jokesFlopped = Math.min(1_000, tone.jokesFlopped + 1);
  }
  if (STOP_JOKES.test(text)) tone.noJokes = true;
  if (START_JOKES.test(text)) tone.noJokes = false;
  return tone;
}

/** The profile as guidance for Ava, once there is enough to go on (empty before that). */
export function describeTone(tone: ToneProfile | null | undefined): string {
  if (!tone) return "";
  const lines: string[] = [];
  if (tone.noJokes) lines.push("They asked you to keep it serious: no jokes or teasing, just be warm and clear.");
  if (tone.n < 4) return lines.join("\n");
  if (tone.pidgin > 0.4) lines.push("They text mostly in Pidgin: answer in easy, relaxed English with a light Pidgin touch where it fits.");
  else if (tone.pidgin < 0.1 && tone.n >= 8) lines.push("They write in plain English: keep yours plain too, little or no Pidgin.");
  if (tone.formal > 0.35) lines.push("They're polite and a bit formal (sir/ma, please): be respectful and calm, light on slang and jokes.");
  if (tone.emoji < 0.1 && tone.n >= 8) lines.push("They hardly use emoji: keep yours rare.");
  else if (tone.emoji > 0.5) lines.push("They use emoji a lot: an emoji or reaction from you fits.");
  if (tone.words < 6) lines.push("They send short messages: keep your replies short.");
  else if (tone.words > 25) lines.push("They write long messages: a fuller answer is fine.");
  if (!tone.noJokes) {
    if (tone.jokesLanded >= 2 && tone.jokesLanded > tone.jokesFlopped * 2) lines.push("They enjoy your jokes and laugh along: be playful with them when the chat is light.");
    else if (tone.laugh > 0.3) lines.push("They laugh a lot in chat: playful is welcome.");
    else if (tone.jokesFlopped > tone.jokesLanded || (tone.laugh < 0.05 && tone.n >= 12)) lines.push("They keep things straight: mostly skip jokes with them.");
  }
  return lines.join("\n");
}
