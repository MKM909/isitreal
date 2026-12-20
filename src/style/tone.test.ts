import assert from "node:assert/strict";
import test from "node:test";

import { describeTone, updateTone, type ToneProfile } from "./tone";

const feed = (messages: Array<[string, string?]>, start?: ToneProfile) => messages.reduce<ToneProfile | undefined>((tone, [text, reply]) => updateTone(tone, text, reply), start)!;

test("a joker who texts in Pidgin gets playful, Pidgin-friendly guidance", () => {
  const tone = feed([["how far"], ["omo e choke 😂", "NEPA again 😂"], ["lol you dey craze", "Small small 😌"], ["abeg wetin dey happen 😂"], ["haha na so", "😂"]]);
  const said = describeTone(tone);
  assert.match(said, /Pidgin/);
  assert.match(said, /playful|enjoy your jokes/);
});

test("a formal person who never laughs gets plain, respectful guidance", () => {
  const formal = Array.from({ length: 12 }, (_, index) => [`Good afternoon sir, kindly confirm if this message is genuine. Thank you number ${index}.`] as [string]);
  const said = describeTone(feed(formal));
  assert.match(said, /respectful/);
  assert.match(said, /skip jokes|plain/);
  assert.doesNotMatch(said, /playful/);
});

test("asking her to be serious turns jokes off until they say otherwise", () => {
  let tone = feed([["hi"], ["ok"], ["hello"], ["this is not funny, be serious", "😂"]]);
  assert.match(describeTone(tone), /keep it serious/);
  tone = updateTone(tone, "ok you're funny sha");
  assert.doesNotMatch(describeTone(tone), /keep it serious/);
});

test("context lines in brackets aren't counted as their words", () => {
  const tone = updateTone(undefined, "[The last messages in the group before this one, oldest first:\nTunde: lol 😂😂]\n\nGood morning sir");
  assert.equal(tone.laugh, 0);
  assert.equal(tone.formal, 1);
});
