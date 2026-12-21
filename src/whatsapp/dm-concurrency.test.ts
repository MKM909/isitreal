import assert from "node:assert/strict";
import test from "node:test";

import { researchQuestion } from "../agent/research";
import type { ModelJsonRequest } from "../agent/model";
import { decideConversationTurn, type ConversationContext } from "./conversation";
import { DmActivityLedger, type DmActivityStore } from "./dm-activity";
import { KeyedWorkQueue } from "./keyed-work-queue";
import { ActiveConversationTurns } from "./conversation-turns";

class MemoryStore implements DmActivityStore {
  private readonly values = new Map<string, unknown>();
  async readMany(keys: string[]) { return new Map(keys.flatMap((key) => this.values.has(key) ? [[key, this.values.get(key)] as const] : [])); }
  async writeMany(entries: Array<[string, unknown]>) { for (const [key, value] of entries) value == null ? this.values.delete(key) : this.values.set(key, value); }
  async keysWithPrefix(prefix: string) { return [...this.values.keys()].filter((key) => key.startsWith(prefix)); }
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

test("keeps 50 DM chats running at once while a new message supersedes only its own draft", async () => {
  const queue = new KeyedWorkQueue(100, 50);
  const turns = new ActiveConversationTurns();
  let active = 0;
  let peak = 0;
  let started = 0;
  let markReady!: () => void;
  let release!: () => void;
  const ready = new Promise<void>((resolve) => { markReady = resolve; });
  const blocked = new Promise<void>((resolve) => { release = resolve; });
  const controllers: AbortController[] = [];
  const jobs = Array.from({ length: 50 }, (_, index) => {
    const jid = `concurrent-${index}`;
    const generation = turns.reserve(jid, { inboxKey: `inbox-${index}`, messageId: `message-${index}` });
    const controller = turns.begin(jid, generation, { inboxKey: `inbox-${index}`, messageId: `message-${index}` });
    controllers.push(controller);
    const queued = queue.enqueue(jid, async () => {
      active += 1;
      peak = Math.max(peak, active);
      started += 1;
      if (started === 50) markReady();
      try { await blocked; }
      finally {
        active -= 1;
        turns.finish(jid, controller);
      }
    });
    assert.equal(queued.accepted, true);
    return queued.done;
  });

  await ready;
  assert.equal(peak, 50);
  turns.reserve("concurrent-17", { inboxKey: "inbox-50", messageId: "message-50" });
  assert.equal(controllers[17]!.signal.aborted, true);
  assert.equal(controllers[16]!.signal.aborted, false);
  assert.equal(controllers[18]!.signal.aborted, false);

  release();
  await Promise.all(jobs);
  assert.equal(queue.active, 0);
});

test("handles 50 new DMs with interleaved checks, search, replies and acknowledgements", async () => {
  const queue = new KeyedWorkQueue(500, 50);
  const ledger = new DmActivityLedger<{ key: { id: string }; message: { conversation: string } }>(new MemoryStore());
  const contexts = new Map<string, ConversationContext>();
  const handled = new Map<string, string[]>();
  const replyCounts = new Map<string, number>();
  let activeFirstTurns = 0;
  let peakFirstTurns = 0;
  let modelCalls = 0;
  let conversationModelCalls = 0;
  let researchAnswerCalls = 0;
  let searchCalls = 0;

  const model = {
    async generateJson() { throw new Error("text generation is used in this synthetic DM run"); },
    async generateText(request: ModelJsonRequest) {
      modelCalls += 1;
      if (request.purpose === "research_answer") {
        researchAnswerCalls += 1;
        return "The CBN update is described in the source I found.\nSOURCES: 1";
      }
      conversationModelCalls += 1;
      const newest = request.userPrompt.split("New user message:\n").at(-1)?.trim() ?? "";
      if (/^check this link/i.test(newest)) return "ACTION: investigate\nCLAIM: This grant link is real.\nREMEMBER: none\nREPLY:";
      if (/^search /i.test(newest)) return "ACTION: search\nCLAIM: Latest CBN announcement\nREMEMBER: none\nREPLY:";
      return "ACTION: reply\nCLAIM: none\nREMEMBER: none\nREPLY: I saw that.";
    },
  };

  const accepted: Array<{ jid: string; id: string; done: Promise<unknown> }> = [];
  for (let index = 0; index < 50; index += 1) {
    const jid = `234${String(800_000_000 + index).padStart(10, "0")}@s.whatsapp.net`;
    const context: ConversationContext = { facts: [], cases: [], turns: [] };
    contexts.set(jid, context);
    handled.set(jid, []);
    const turns = [
      "Check this link, is the grant real? https://grant-example.invalid",
      ["No I didn’t", "I clicked but didn’t enter anything", "Yes, I entered my OTP", "I paid them"][index % 4]!,
      "search the latest CBN announcement",
      "Thx",
    ];
    turns.forEach((text, turnIndex) => {
      const id = `${jid}-${turnIndex}`;
      const message = { key: { id }, message: { conversation: text } };
      const queued = queue.enqueue(jid, async () => {
        await ledger.recordInbound(jid, id, message);
        const memory = contexts.get(jid)!;
        memory.turns.push({ role: "user", text, at: new Date().toISOString() });
        const decision = await decideConversationTurn(model, memory, text);
        if (turnIndex === 0) {
          activeFirstTurns += 1;
          peakFirstTurns = Math.max(peakFirstTurns, activeFirstTurns);
          await pause(index % 3);
          activeFirstTurns -= 1;
          assert.equal(decision.action, "investigate");
          memory.turns.push({ role: "assistant", text: "Have you opened the link or typed anything into it?", at: new Date().toISOString() });
        } else if (turnIndex === 1) {
          assert.equal(decision.action, "reply");
          const expectedReport = ["none", "clicked_link", "shared_code", "paid_money"][index % 4];
          assert.equal(decision.reported, expectedReport);
          assert.ok(decision.reply.length > 0);
        } else if (turnIndex === 2) {
          assert.equal(decision.action, "search");
          const result = await researchQuestion({
            model,
            search: { async search() { searchCalls += 1; await pause(index % 2); return [{ title: "CBN update", url: `https://cbn.gov.ng/update/${index}`, description: "Official update", provider: "brave" }]; } },
            fetcher: { async fetch(url) { return { url, status: 200, contentType: "text/html", title: "CBN update", text: "The Central Bank published this update.", redirects: [url], indicators: [] }; } },
          }, decision.claimToCheck);
          assert.match(result.answer, /CBN update/i);
          memory.turns.push({ role: "assistant", text: result.answer, at: new Date().toISOString() });
        } else {
          assert.equal(decision.action, "reply");
          assert.match(decision.reply, /anytime/i);
        }
        handled.get(jid)!.push(id);
        replyCounts.set(jid, (replyCounts.get(jid) ?? 0) + 1);
        await ledger.markHandled(jid, id);
      });
      assert.equal(queued.accepted, true, `message ${id} from a new number should be queued`);
      accepted.push({ jid, id, done: queued.done });
    });
  }

  await Promise.all(accepted.map((entry) => entry.done));
  assert.equal(accepted.length, 200);
  assert.equal(new Set(accepted.map((entry) => entry.jid)).size, 50);
  assert.equal(modelCalls, 150);
  assert.equal(conversationModelCalls, 100, "thanks and the answer to Ava's safety question should not spend model calls");
  assert.equal(researchAnswerCalls, 50);
  assert.equal(searchCalls, 100, "each search runs its two deterministic query variants");
  assert.ok(peakFirstTurns > 1, "a slow check in one chat must not stop other DMs");

  for (const jid of contexts.keys()) {
    assert.equal(handled.get(jid)?.length, 4, `${jid} must receive all four turns in order`);
    assert.equal(replyCounts.get(jid), 4);
    assert.deepEqual(handled.get(jid), [0, 1, 2, 3].map((index) => `${jid}-${index}`));
  }
  const activity = await ledger.listActive();
  assert.equal(activity.length, 50);
  assert.ok(activity.every((chat) => chat.unattended.length === 0));
});
