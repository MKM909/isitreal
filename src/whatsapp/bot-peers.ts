/**
 * Other bots in a group (e.g. another AI assistant someone added). Two bots answering each other
 * burn tokens and look creepy, so Ava talks to people, not bots:
 *  - a sender that looks automated gets asked, by the model in Ava's own words, whether it's a bot;
 *  - once it is a bot (it says so, or keeps acting like one after being asked), Ava says once that
 *    she only chats with people, then stays quiet, except for a clear, specific request, a few an hour;
 *  - whatever the verdict, a rapid back-and-forth with one sender is cut off (the loop breaker).
 */
export type PeerVerdict = "bot" | "human";

export interface PeerState {
  reasons: string[];
  askedAt?: number;
  verdict?: PeerVerdict;
  toldAt?: number;
  /** When Ava answered this sender, newest last. */
  replies: number[];
  /** How fast they wrote after Ava's previous message, in ms, newest last. */
  quickFollows: number[];
  pausedUntil?: number;
}

export type PeerAction =
  | { kind: "normal" }
  | { kind: "ask"; note: string }
  | { kind: "tell"; note: string }
  | { kind: "explicit"; note: string }
  | { kind: "silent"; why: string };

const SELF_IDENTIFIES = /\b(?:i(?:'m| am) (?:an? )?(?:ai|bot|chatbot|assistant|language model|llm|automated)|as an ai\b|i(?:'m| am) not (?:a )?(?:human|real person)|my training data|i was (?:built|trained|programmed)|i(?:'m| am) (?:a |an )?(?:virtual|digital) assistant)/i;
const BOT_NAME = /(?:\bbot\b|bot$|\bassistant\b|\bai\b|\bgpt\b|\bagent\b|\bcopilot\b|\bllm\b|\bautomated\b)/i;

/** Signs that a sender is automated, from one message. */
export function botSignals(input: { name?: string; text: string; msSinceAva?: number }): string[] {
  const reasons: string[] = [];
  if (input.name && BOT_NAME.test(input.name)) reasons.push(`its name "${input.name.slice(0, 40)}" sounds like a bot`);
  if (SELF_IDENTIFIES.test(input.text)) reasons.push("it describes itself as an AI or bot");
  if (/\*\*[^*\n]{2,80}\*\*|^#{1,3} |\n[-•] .+\n[-•] /m.test(input.text) && input.text.length > 200) reasons.push("it writes long, formatted answers like a chatbot");
  if (input.msSinceAva !== undefined && input.msSinceAva < 6_000 && input.text.length > 150) reasons.push("it answers you within seconds with long messages");
  return reasons;
}

/** Their answer to "are you a bot?". */
export function answerToBotQuestion(text: string): PeerVerdict | null {
  const plain = text.trim().toLowerCase();
  if (SELF_IDENTIFIES.test(text) || /^(?:yes|yeah|yep|yup|correct|true|guilty)\b|\b(?:i(?:'m| am) (?:a |an )?(?:bot|ai|assistant))\b/.test(plain)) return "bot";
  if (/^(?:no|nope|nah|lol no)\b|\b(?:i(?:'m| am) (?:a )?(?:human|person|real)|not a bot|real person)\b/.test(plain)) return "human";
  return null;
}

/** A clear, specific request to Ava ("Ava, check this link", "can you tell me …?"), the only thing a bot gets answered. */
export function isExplicitRequest(text: string, addressedDirectly: boolean): boolean {
  if (!addressedDirectly) return false;
  // A question put to her, or a link with an ask; advice it's handing out ("always verify links") isn't one.
  return /\?\s*$/.test(text.trim()) || (/https?:\/\//i.test(text) && /\b(?:check|verify|is (?:this|it)|safe|real|legit)\b/i.test(text));
}

export class BotPeers {
  private readonly peers = new Map<string, PeerState>();

  get(key: string): PeerState {
    let state = this.peers.get(key);
    if (!state) {
      state = { reasons: [], replies: [], quickFollows: [] };
      this.peers.set(key, state);
      if (this.peers.size > 5_000) this.peers.delete(this.peers.keys().next().value as string);
    }
    return state;
  }

  restore(key: string, saved: Partial<PeerState> | null | undefined): void {
    if (!saved?.verdict) return;
    const state = this.get(key);
    state.verdict = saved.verdict;
    state.toldAt = saved.toldAt;
    state.askedAt = saved.askedAt;
  }

  /** Called for each message from this sender that would reach Ava. Returns what she should do. */
  decide(key: string, input: { name?: string; text: string; msSinceAva?: number; addressedDirectly: boolean }, now = Date.now()): PeerAction {
    const state = this.get(key);
    for (const reason of botSignals(input)) if (!state.reasons.includes(reason)) state.reasons.push(reason);
    // Only long messages arriving within seconds count: a person can fire off "lol ok" fast, but not
    // a paragraph straight after reading hers.
    if (input.msSinceAva !== undefined) state.quickFollows = [...state.quickFollows, input.text.length >= 120 ? input.msSinceAva : Infinity].slice(-6);

    if (state.askedAt && !state.verdict) {
      const answer = answerToBotQuestion(input.text);
      if (answer) state.verdict = answer;
      else if (now - state.askedAt > 0 && botSignals(input).length) state.verdict = "bot";
    }
    if (!state.verdict && SELF_IDENTIFIES.test(input.text)) state.verdict = "bot";

    if (state.pausedUntil && state.pausedUntil > now) return { kind: "silent", why: "paused after a rapid back-and-forth" };
    // Loop breaker: four or more answers to the same sender in three minutes, each of theirs
    // arriving within seconds of hers, is two machines talking. Pause for ten minutes.
    const recent = state.replies.filter((at) => now - at < 3 * 60_000);
    const fastFollows = state.quickFollows.slice(-4).filter((ms) => ms < 10_000).length;
    if (recent.length >= 4 && fastFollows >= 3 && state.verdict !== "human") {
      state.pausedUntil = now + 10 * 60_000;
      return { kind: "silent", why: "rapid back-and-forth with one sender" };
    }

    if (state.verdict === "human") return { kind: "normal" };
    if (state.verdict === "bot") {
      if (!state.toldAt) {
        state.toldAt = now;
        return { kind: "tell", note: "[This sender is an automated bot, not a person. In your own words and in one or two short sentences, tell it you only chat with people, so you won't keep replying, but if it has a specific question for you, you can answer it. Don't answer anything else it said.]" };
      }
      const lastHour = state.replies.filter((at) => now - at < 60 * 60_000).length;
      if (isExplicitRequest(input.text, input.addressedDirectly) && lastHour < 3) {
        return { kind: "explicit", note: "[This sender is another bot. Answer only its specific request, as briefly as you can, and don't start a conversation with it.]" };
      }
      return { kind: "silent", why: "sender is a bot" };
    }
    if (state.reasons.length && !state.askedAt) {
      state.askedAt = now;
      return { kind: "ask", note: `[This sender might be an automated bot (${state.reasons.join("; ")}). Before anything else, ask it in your own words, casually and in one short line, whether it's a bot or a person. Don't start a check or a long answer for it until you know.]` };
    }
    return { kind: "normal" };
  }

  noteReply(key: string, now = Date.now()): void {
    const state = this.get(key);
    state.replies = [...state.replies.filter((at) => now - at < 60 * 60_000), now].slice(-20);
  }

  snapshot(key: string): Partial<PeerState> | null {
    const state = this.peers.get(key);
    return state?.verdict ? { verdict: state.verdict, toldAt: state.toldAt, askedAt: state.askedAt } : null;
  }
}
