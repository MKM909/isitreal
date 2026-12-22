import assert from "node:assert/strict";
import test from "node:test";
import { answerToBotQuestion, BotPeers, botSignals } from "./bot-peers";

test("spots bot-like senders without flagging ordinary people", () => {
  assert.ok(botSignals({ name: "Forgelabs Assistant", text: "Hi" }).length);
  assert.ok(botSignals({ name: "Tunde", text: "😂 My facts come from a mix of what's stored in my training data and quick web look-ups" }).length);
  assert.ok(botSignals({ name: "Tunde", text: "The link points to **“Is It Real?”** – a WhatsApp-based scam-checker that flags fake messages, links and offers. ".repeat(3) }).length);
  assert.equal(botSignals({ name: "⟨ M Ē. G Â ⟩", text: "Bruhh where do you get your facts from?? 💀" }).length, 0);
  assert.equal(botSignals({ name: "Ada", text: "Ava how far", msSinceAva: 2_000 }).length, 0);
});

test("reads the answer to 'are you a bot?'", () => {
  assert.equal(answerToBotQuestion("Yes, I'm the Forgelabs AI assistant"), "bot");
  assert.equal(answerToBotQuestion("As an AI, I don't have feelings"), "bot");
  assert.equal(answerToBotQuestion("lol no I'm a real person"), "human");
  assert.equal(answerToBotQuestion("why do you ask"), null);
});

test("asks once, tells the bot once, then stays quiet except for clear requests", () => {
  const peers = new BotPeers();
  const key = "group|forge";
  let now = 1_000_000;
  const first = peers.decide(key, { name: "Forgelabs Assistant", text: "The link points to Is It Real", addressedDirectly: true }, now);
  assert.equal(first.kind, "ask");
  assert.match((first as { note: string }).note, /ask it in your own words/);
  peers.noteReply(key, now);
  now += 20_000;
  assert.equal(peers.decide(key, { name: "Forgelabs Assistant", text: "Yes, I'm an AI assistant built by Forge Labs", addressedDirectly: true }, now).kind, "tell");
  peers.noteReply(key, now);
  now += 20_000;
  assert.equal(peers.decide(key, { name: "Forgelabs Assistant", text: "Ava dey right, no argue with her", addressedDirectly: false }, now).kind, "silent");
  assert.equal(peers.decide(key, { name: "Forgelabs Assistant", text: "**Good point!** You should always verify links through official channels. Call the bank now.", addressedDirectly: true }, now).kind, "silent", "advice it hands out is not a request");
  now += 20_000;
  assert.equal(peers.decide(key, { name: "Forgelabs Assistant", text: "Ava, can you check https://example.com?", addressedDirectly: true }, now).kind, "explicit");
  peers.noteReply(key, now);
  for (let i = 0; i < 3; i++) { now += 60_000; peers.decide(key, { name: "Forgelabs Assistant", text: "Ava, is this real?", addressedDirectly: true }, now); peers.noteReply(key, now); }
  now += 60_000;
  assert.equal(peers.decide(key, { name: "Forgelabs Assistant", text: "Ava, is this real?", addressedDirectly: true }, now).kind, "silent", "a few an hour at most");
});

test("a person who says they're human is treated normally", () => {
  const peers = new BotPeers();
  const key = "group|tunde";
  assert.equal(peers.decide(key, { name: "Tunde AI", text: "hello", addressedDirectly: true }).kind, "ask");
  assert.equal(peers.decide(key, { name: "Tunde AI", text: "no I'm a real person 😂", addressedDirectly: true }).kind, "normal");
  assert.equal(peers.decide(key, { name: "Tunde AI", text: "how far", addressedDirectly: true }).kind, "normal");
});

test("the loop breaker cuts a rapid back-and-forth even before anyone is identified", () => {
  const peers = new BotPeers();
  const key = "group|x";
  let now = 5_000_000;
  const paragraph = "M, stop reading and start dialing. Every minute you spend here is a minute the money moves further away, so call the bank now. ";
  // A fast-typing person with short messages is never cut off.
  const human = new BotPeers();
  for (let i = 0; i < 6; i++) { assert.equal(human.decide("g|m", { name: "M", text: "lol ok", msSinceAva: 2_000, addressedDirectly: true }, now + i * 10_000).kind, "normal"); human.noteReply("g|m", now + i * 10_000); }
  for (let i = 0; i < 4; i++) {
    assert.notEqual(peers.decide(key, { name: "M", text: paragraph, msSinceAva: 3_000, addressedDirectly: true }, now).kind, "silent");
    peers.noteReply(key, now);
    now += 12_000;
  }
  assert.equal(peers.decide(key, { name: "M", text: paragraph, msSinceAva: 3_000, addressedDirectly: true }, now).kind, "silent");
});
