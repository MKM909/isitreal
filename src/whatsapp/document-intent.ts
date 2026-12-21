export type DocumentIntent =
  | { kind: "summary" | "walkthrough" | "question" | "save" }
  | { kind: "summary_and_save" | "walkthrough_and_save" | "question_and_save" };

export const DOCUMENT_CHOICE_TTL_MS = 30 * 60_000;

/** A later choice is bound to the chat and, in groups, the exact sender. */
export function documentChoiceKey(chatJid: string, senderJid?: string | string[]): string {
  const ids = (Array.isArray(senderJid) ? senderJid : senderJid ? [senderJid] : []).filter(Boolean);
  if (!ids.length) return `dm:${chatJid}`;
  const stable = ids.sort((left, right) => Number(right.endsWith("@s.whatsapp.net")) - Number(left.endsWith("@s.whatsapp.net")))[0]!;
  const sender = stable.split("@")[0]!.split(":")[0]!.toLowerCase();
  return `group:${chatJid}:${sender}`;
}

/** A group document can only be read when Baileys identifies the requester as its sender. */
export function isDocumentSender(requesterJid?: string | string[], documentSenderJid?: string): boolean {
  if (!requesterJid || !documentSenderJid) return false;
  const ids = (Array.isArray(requesterJid) ? requesterJid : [requesterJid]).map((jid) => jid.split("@")[0]!.split(":")[0]!.toLowerCase());
  const sender = documentSenderJid.split("@")[0]!.split(":")[0]!.toLowerCase();
  return ids.includes(sender);
}

/** Explicit intent only. A file by itself or a vague "yes" must never trigger a read or upload. */
export function detectDocumentIntent(input: string): DocumentIntent | null {
  const text = input.trim().toLowerCase().replace(/\s+/g, " ");
  if (!text) return null;

  const save = /\b(?:save|keep|store)\s+(?:this|it|that|(?:the|my)\s+(?:document|file|pdf|docx)|(?:document|file|pdf|docx))(?:\s+(?:for me|for later|later))?\b/i.test(text)
    || /^\s*(?:please\s+)?(?:save|keep|store)(?:\s+it)?\s*[.!🙏]*\s*$/i.test(text);
  const walkthrough = /\b(?:read|go through|walk me through|explain|break down)\b.{0,80}\b(?:this|it|that|document|file|pdf|docx)\b/i.test(text)
    || /\b(?:read|go through|walk me through|explain|break down) (?:it|this|that)\b/i.test(text);
  const summary = /\b(?:summari[sz]e|give me the gist|key points|main points|overview)\b/i.test(text)
    || /\b(?:give me|can you give me|i want|i need|make) (?:a )?summary\b/i.test(text)
    || /^\s*summary\s*[.!]?\s*$/i.test(text);
  const question = /\b(?:what does (?:this|it|that)\b|what(?:'s| is) (?:in|on|this|that|it|the (?:document|file|pdf|docx|invoice|contract|letter|report|form|notice))\b|what is this\b|is this .{0,50}\b(?:real|fake|safe|legit|about|saying|document|file|agreement|notice|message|invoice|contract|letter|report|form)\b|does this (?:say|mean|contain)\b|can you tell me what\b|tell me what\b|is it (?:real|fake|safe|legit)\b|what are the (?:terms|risks|dates|amounts)\b|what does page \d+\b)\b/i.test(text);

  const readKind = summary ? "summary" : walkthrough ? "walkthrough" : question ? "question" : null;
  if (save && readKind) return { kind: readKind === "summary" ? "summary_and_save" : readKind === "question" ? "question_and_save" : "walkthrough_and_save" };
  if (save) return { kind: "save" };
  if (readKind) return { kind: readKind };
  return null;
}

/** A short acknowledgement to the choice prompt should ask for a specific option, not trigger work. */
export function isDocumentChoiceAcknowledgement(input: string): boolean {
  return /^\s*(?:yes|yeah|yep|yup|sure|okay|ok|please|go ahead|do it|that one)(?:\s+please)?\s*[.!👍😊🙏]*\s*$/i.test(input);
}

export function isDocumentChoiceDecline(input: string): boolean {
  return /^\s*(?:no|no thanks|not now|cancel|never mind|nevermind|leave it)\s*[.!🙏]*\s*$/i.test(input);
}

interface PendingChoice<T> { value: T; expiresAt: number }

export class PendingDocumentChoices<T> {
  private readonly entries = new Map<string, PendingChoice<T>>();

  set(key: string, value: T, now = Date.now()): void {
    this.entries.delete(key);
    this.entries.set(key, { value, expiresAt: now + DOCUMENT_CHOICE_TTL_MS });
    if (this.entries.size > 500) this.entries.delete(this.entries.keys().next().value as string);
  }

  get(key: string, now = Date.now()): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= now) {
      this.entries.delete(key);
      return undefined;
    }
    return entry.value;
  }

  take(key: string, now = Date.now()): T | undefined {
    const value = this.get(key, now);
    this.entries.delete(key);
    return value;
  }

  delete(key: string): void { this.entries.delete(key); }
}

/** Prevents two overlapping instructions from starting the same read for one attachment. */
export class ActiveDocumentReads {
  private readonly keys = new Set<string>();

  begin(key: string): boolean {
    if (this.keys.has(key)) return false;
    this.keys.add(key);
    return true;
  }

  finish(key: string): void { this.keys.delete(key); }
}
