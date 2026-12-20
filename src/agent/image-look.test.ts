import assert from "node:assert/strict";
import test from "node:test";

import { describeSentImage, parseImageLook, REFERS_TO_PICTURE } from "./image-look";
import { collectBareDomains } from "./investigation";
import { isPidgin } from "@/style/pipeline";
import { parseTurnText } from "@/whatsapp/conversation";

test("parses what the model saw in a picture", () => {
  const look = parseImageLook("KIND: ad_or_flyer\nDESCRIPTION: A flyer using the OPay logo promising N50,000.\nTEXT: OPay N50,000\nhttps://gifmi.site/x");
  assert.equal(look.kind, "ad_or_flyer");
  assert.match(look.description, /OPay logo/);
  assert.equal(look.text, "OPay N50,000\nhttps://gifmi.site/x");
  assert.equal(parseImageLook("KIND: photo\nDESCRIPTION: A cat.\nTEXT: none").text, "");
  const message = describeSentImage(look, "is this real?");
  assert.ok(message.startsWith("is this real?\n\n[Photo they sent. You can see it.]"));
  assert.match(describeSentImage(look, "", { quoted: true }), /^\[The picture they are asking about/);
});

test("spots follow-ups about a picture", () => {
  for (const text of ["What is in the image", "is it AI generated?", "is this real or fake", "who edited this pic"]) assert.ok(REFERS_TO_PICTURE.test(text), text);
  assert.ok(!REFERS_TO_PICTURE.test("how are you"));
});

test("treats typed domains without http as links", () => {
  assert.deepEqual(collectBareDomains("xenontab.xyz"), ["https://xenontab.xyz"]);
  assert.deepEqual(collectBareDomains("check www.gifmi.site."), ["https://www.gifmi.site"]);
  assert.deepEqual(collectBareDomains("mail a@b.com or https://x.com/a"), []);
  assert.deepEqual(collectBareDomains("I'm fine. ok.so v1.2.3"), []);
});

test("group chatter can be ignored, and 'ignore am' counts as Pidgin", () => {
  assert.equal(parseTurnText("ACTION: ignore\nCLAIM: none\nREPORTED: none\nREMEMBER: none\nFOLLOWUP: none\nREPLY:").action, "ignore");
  assert.ok(isPidgin("Still the other bot. Ignore am."));
  assert.ok(!isPidgin("I am going to ignore it."));
});

test("a link on its own is checked as a link, not a claim", async () => {
  const { isLinkOnly } = await import("./investigation");
  for (const text of ["xenontab.xyz", "www.gifmi.site", "https://bit.ly/4ArTlD6 is this real?", "check this link pls gifmi.site"]) assert.ok(isLinkOnly(text), text);
  for (const text of ["FG is giving N50,000 to everyone https://gifmi.site/x", "hello", "Is the ministry giving free laptops?"]) assert.ok(!isLinkOnly(text), text);
});

test("the 'did you open it?' question is always its own message", async () => {
  const { separateClickQuestion } = await import("@/whatsapp/conversation");
  assert.deepEqual(
    separateClickQuestion(["That link is a scam. Don't click it.\n\nHave you already opened the link or typed anything into it? Tell me and I'll help you."]),
    ["That link is a scam. Don't click it.", "Have you already opened the link or typed anything into it? Tell me and I'll help you."],
  );
  assert.deepEqual(separateClickQuestion(["It's fake.", "Did you open it? If you did, tell me."]), ["It's fake.", "Did you open it? If you did, tell me."]);
  assert.deepEqual(separateClickQuestion(["No danger signs. Want the sources?"]), ["No danger signs. Want the sources?"]);
});

test("bare group acknowledgements need no reply", async () => {
  const { isBareAcknowledgement } = await import("@/whatsapp/conversation");
  for (const text of ["ok", "Ok.", "noted 🫡", "👍👍", "lol ok", "Okay!", "🙏"]) assert.ok(isBareAcknowledgement(text), text);
  for (const text of ["ok but is it real?", "thanks Ava", "hi", "ok what about this link gifmi.site"]) assert.ok(!isBareAcknowledgement(text), text);
});
