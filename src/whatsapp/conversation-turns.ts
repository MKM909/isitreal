export interface SupersededConversationMessage {
  inboxKey?: string;
  messageId?: string;
}

interface ActiveConversationTurn extends SupersededConversationMessage {
  controller: AbortController;
  generation: number;
}

/** Cancels only unfinished work in the same chat and retains its inbox ids for recovery bookkeeping. */
export class ActiveConversationTurns {
  private readonly active = new Map<string, ActiveConversationTurn>();
  private readonly superseded = new Map<string, SupersededConversationMessage[]>();
  private readonly generations = new Map<string, number>();
  private readonly reservations = new Map<string, { generation: number; message: SupersededConversationMessage }>();

  /** Reserve arrival order before async preprocessing starts, so even an image/OCR wait is supersedable. */
  reserve(chatId: string, message: SupersededConversationMessage = {}): number {
    const previous = this.reservations.get(chatId);
    if (previous) this.track(chatId, previous.message);
    const generation = (this.generations.get(chatId) ?? 0) + 1;
    this.generations.set(chatId, generation);
    this.cancelActive(chatId);
    this.reservations.set(chatId, { generation, message });
    return generation;
  }

  begin(chatId: string, generation: number, message: SupersededConversationMessage = {}): AbortController {
    const controller = new AbortController();
    if (this.generations.get(chatId) !== generation) {
      controller.abort(new Error("A newer message arrived in this chat."));
      return controller;
    }
    this.active.set(chatId, { controller, generation, ...message });
    return controller;
  }

  private cancelActive(chatId: string): SupersededConversationMessage | null {
    const turn = this.active.get(chatId);
    if (!turn) return null;
    this.active.delete(chatId);
    turn.controller.abort(new Error("A newer message arrived in this chat."));
    const message = { inboxKey: turn.inboxKey, messageId: turn.messageId };
    this.track(chatId, message);
    return message;
  }

  finish(chatId: string, controller: AbortController): void {
    if (this.active.get(chatId)?.controller === controller) this.active.delete(chatId);
  }

  releaseReservation(chatId: string, generation: number): void {
    if (this.reservations.get(chatId)?.generation === generation) this.reservations.delete(chatId);
  }

  takeSuperseded(chatId: string): SupersededConversationMessage[] {
    const messages = this.superseded.get(chatId) ?? [];
    this.superseded.delete(chatId);
    return messages;
  }

  restoreSuperseded(chatId: string, messages: SupersededConversationMessage[]): void {
    if (!messages.length) return;
    for (const message of messages) this.track(chatId, message);
  }

  private track(chatId: string, message: SupersededConversationMessage): void {
    if (!message.inboxKey && !message.messageId) return;
    const pending = this.superseded.get(chatId) ?? [];
    if (pending.some((item) => (message.inboxKey && item.inboxKey === message.inboxKey)
      || (message.messageId && item.messageId === message.messageId))) return;
    pending.push(message);
    this.superseded.set(chatId, pending);
  }
}
