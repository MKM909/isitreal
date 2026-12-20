export const RECENT_SAVED_FILE_WINDOW_MS = 30 * 60_000;

/** Conservative phrases that clearly ask Ava to retrieve a saved attachment. */
export function isClearSavedFileRequest(text: string): boolean {
  if (/\b(?:list|what\s+have\s+i\s+saved|everything|all\s+my\s+files)\b/i.test(text)) return false;
  const asksToRetrieve = /\b(?:send|show|pull\s+up|get|fetch|retrieve|bring|find)\b/i.test(text);
  const namesAnAttachment = /\b(?:saved|file|photo|picture|pic|image|document|pdf|slip|receipt|video|audio|attachment)\b/i.test(text);
  return asksToRetrieve && namesAnAttachment;
}

/** "What did it look like?" is a follow-up; only explicit resend wording permits a duplicate. */
export function isExplicitFileResend(text: string): boolean {
  return /\b(?:resend|send\s+(?:it|that|the\s+\w+)\s+again|send\s+again|again\s+please|one\s+more\s+time|another\s+copy)\b/i.test(text);
}

/** Save actions must be supported by the current message, not something in old chat context. */
export function isExplicitFileSaveRequest(text: string): boolean {
  return /^\s*(?:save|keep|store)\b/i.test(text)
    || /\b(?:save|keep|store|hold|remember)\b.{0,40}\b(?:this|it|that|for me|pic|picture|photo|image|file|document|video|attachment|one)\b/i.test(text)
    || /\b(?:hold on to|hang on to|keep safe|don't lose|dont lose)\b.{0,40}\b(?:this|it|that|pic|picture|photo|image|file|one)\b/i.test(text);
}

export function fileSaveDisposition(
  explicitRequest: boolean,
  hasFreshAttachment: boolean,
  recentlySavedLabel?: string,
): "ignore" | "save" | "already-saved" | "needs-file" {
  if (!explicitRequest) return "ignore";
  if (hasFreshAttachment) return "save";
  if (recentlySavedLabel?.trim()) return "already-saved";
  return "needs-file";
}

/** Natural fallback when a stale model action doesn't match the current group message. */
export function staleSaveReply(message: string, hasAttachment: boolean): string {
  if (/(?:^|[^a-z])(?:bug|issue|problem|wrong)(?:$|[^a-z])/i.test(message)) return "Another bug? Tell me what happened.";
  if (/(?:^|[^a-z])(?:see|look at|what's in|what is in)(?:$|[^a-z])/i.test(message) && hasAttachment) return "I can see it. What would you like to know about the picture?";
  if (hasAttachment) return "I can see the picture. What would you like me to do with it?";
  return "What did you mean by that?";
}

/** Claims an attachment while its upload and record write are in flight. */
export class FileSaveTracker {
  private readonly pending = new Set<string>();

  begin(key: string): boolean {
    if (this.pending.has(key)) return false;
    this.pending.add(key);
    return true;
  }

  complete(key: string): void {
    this.pending.delete(key);
  }
}

/** Singular or vague requests must not fan out to several saved attachments. */
export function needsFileClarification(query: string, matchCount: number, listing = false): boolean {
  if (listing || matchCount <= 1) return false;
  return !/\b(?:all|both|these|them|files|photos|pics|pictures|images|documents|attachments)\b/i.test(query);
}

/** Whether the last detached task may clear composing without stepping on a live reply. */
export function shouldPauseAfterBackgroundWork(chatWork: number, activeChecks: number, backgroundWork: number): boolean {
  return chatWork === 0 && activeChecks === 0 && backgroundWork === 0;
}

type DeliveryStart<T> = { state: "started" } | { state: "pending" } | { state: "recent"; value: T };

/** Prevents overlapping retrievals and repeat sends within the recent-file window. */
export class RecentFileDeliveryTracker<T> {
  private readonly pending = new Set<string>();
  private readonly recent = new Map<string, { value: T; at: number }>();

  constructor(private readonly windowMs = RECENT_SAVED_FILE_WINDOW_MS) {}

  begin(key: string, explicitResend: boolean, now = Date.now()): DeliveryStart<T> {
    if (this.pending.has(key)) return { state: "pending" };
    const previous = this.recent.get(key);
    if (previous && now - previous.at < this.windowMs && now >= previous.at && !explicitResend) {
      return { state: "recent", value: previous.value };
    }
    if (previous && (now < previous.at || now - previous.at >= this.windowMs)) this.recent.delete(key);
    this.pending.add(key);
    return { state: "started" };
  }

  complete(key: string, value: T, now = Date.now()): void {
    this.pending.delete(key);
    this.recent.delete(key);
    this.recent.set(key, { value, at: now });
    if (this.recent.size > 2_000) this.recent.delete(this.recent.keys().next().value as string);
  }

  fail(key: string): void {
    this.pending.delete(key);
  }
}
