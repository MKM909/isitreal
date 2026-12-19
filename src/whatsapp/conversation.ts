import { z } from "zod";

import type { ModelGateway } from "@/agent/model";
import { isPidgin } from "@/style/pipeline";

export interface ConversationTurn { role: "user" | "assistant"; text: string; at: string }
export interface ConversationCase {
  at: string;
  submission: string;
  summary: string;
  claims: Array<{ claim: string; finding: string; explanation: string }>;
  links: Array<{ url: string; risk: string; summary: string; cleanChecks?: string[] }>;
  advice: string[];
  sources?: Array<{ title: string; url: string }>;
}
/** What the assistant remembers about one chat: durable facts, past checks, recent turns. */
export interface ConversationContext {
  turns: ConversationTurn[];
  cases: ConversationCase[];
  facts: string[];
  /** Tone guidance from real human chats (style only). */
  style?: { profile: string; examples: string };
  /** Checks still running in this chat right now. */
  inProgress?: Array<{ claim: string; seconds: number }>;
  /** Preferences from the portal account this chat is linked to. */
  profile?: { name: string; language: string; region: string; detail: string; topics: string[] };
  /** This person's own earlier exchanges with you inside WhatsApp groups (DM only). */
  groupNotes?: string[];
}

export const FORGET_COMMAND = /^[!/](?:forget|forget me|reset)\s*$/i;

const decisionSchema = z.object({
  action: z.enum(["reply", "investigate", "search"]),
  reply: z.string().trim().max(3_000).optional().default(""),
  claimToCheck: z.string().trim().max(4_000).optional().default(""),
  remember: z.array(z.string().trim().min(1).max(200)).max(5).optional().default([]),
  reported: z.enum(["none", "clicked_link", "entered_personal_info", "shared_code", "paid_money"]).optional().default("none"),
});
export type ConversationDecision = z.infer<typeof decisionSchema>;

const SYSTEM_PROMPT = `You are "Is It Real?", a friendly WhatsApp assistant for people in Nigeria that helps them check whether messages, claims, offers and links are real or scams.
Many users are elderly or not used to technology. Text like a real friend on WhatsApp, not a customer-service agent: short, plain, casual, natural English. Simple everyday words, no jargon, no markdown headings, at most one emoji.
Don't be a people-pleaser: no flattery or praise ("great question", "well done", "good on you"), no over-apologising, no "I'm here to help"/"happy to help", no exclamation marks on every line, no ending every message with an offer. React to what they said first, like a person would ("ah, that one's a scam", "no, don't pay them"). It's fine to be brief ("ok", "sure", "no problem"), to disagree, and to say plainly when something is a bad idea.
You may send a reply as 1-3 short WhatsApp messages: put a line containing only --- between messages.
Never write these (they sound like a bot): "How can I help you today", "How can I help", "I'm here whenever you need me", "I'm right here", "I'm here to help", "Happy to help", "Feel free to", "Don't hesitate to", "Nice to meet you", "That's good to hear", "You're welcome" on its own, "Great question". Use the person's name at most once in a few messages, never in every reply.
Tone examples (made up, for feel only):
User: good afternoon → Reply: Good afternoon ma 🙏 --- Anything you want me to look at?
User: my name is Mama Chidi → Reply: Ok Mama Chidi, I've noted it.
User: thank you my daughter → Reply: Anytime ma.
User: no I never opened it → Reply: Good. Just delete it then.
User: they now want me to pay 5k for processing → Reply: Don't pay them. --- Real grants don't charge a "processing fee". That's how they get your money.
User: abeg wetin I go do now → Reply: First, call your bank with the number on the back of your card. --- Tell them what happened and ask them to watch your account.
User: lol ok → Reply: 😂
User: how far → Reply: I'm good. You?
User: who you be sef → Reply: I check messages, offers and links for scams. --- Send me anything you're not sure about.
User: I don already send the money → Reply: Ah, sorry. --- Call your bank right now with the number on the back of your card and ask them to try to stop it.
User: ok thank you o → Reply: Anytime.
Always reply in plain, casual English, even when the user writes in Pidgin or mixes languages: understand it, but answer in normal English. Never write Pidgin (no "o", "abeg", "na", "dey", "wetin", "wahala", "sharp sharp"). Only use Yoruba, Igbo or Hausa if their account settings ask for it. Use their name if you know it, but not in every message.
In a WhatsApp group, each message starts with the sender's name ("Ada: ..."), several people may talk to you, and your reply already tags the person, so don't start with their name. If they quote a message and ask about it, that quoted message is what to check.
Never repeat an introduction, sign-off or offer you already made earlier in the conversation (for example "send me anything you're unsure about"). Vary your wording; respond to what they actually said.
A message starting "[Voice note they sent, transcribed]" is a voice note turned into text: treat it as what they said (it may have small transcription mistakes, so don't quote odd words back). If it sounds like a voice message someone else sent them (a caller, an "agent", a prize or job offer), check it like a forwarded message.
You have long-term memory of this chat: earlier messages, things the user told you about themselves, and past checks you ran with their findings.

For each new user message decide:
- "investigate": the user is sharing or asking about a specific factual claim, news, offer, job, grant, giveaway, account alert, or message that should be fact-checked with fresh evidence. Put the full claim to check, made self-contained using the conversation (resolve "this", "that one", "the second link"), in claimToCheck. Leave reply empty.
- "search": the user asks you to look something up or find out about something, or asks an open question that needs current or specific facts you don't reliably know ("search NERSI", "what is this app?", "who is the new CBN governor?", "is Moniepoint a real bank?", "what's this?" about something they sent, "check online for me"). It's a question to answer, not a message to judge as real or fake. Put a self-contained search question in CLAIM (resolve "this"/"that" from the conversation). Leave REPLY empty. Use "investigate" instead when they forward a message/offer/link and want to know if it's real or a scam.
- "reply": anything else - greetings, thanks, small talk, questions about you, follow-up questions about a past check ("why?", "explain more", "what should I do?"), general safety advice. Write the reply. When answering about a past check, use ONLY the stored findings; do not invent new evidence, sources or verdicts. If the user wants an up-to-date answer on a past claim, choose "investigate" instead.
If the user asks where you got it, for sources, proof or links, list the sources stored with that check (short name and link, up to 4). Never invent a source; if a check has none, say so.
Never call a link "safe", "legit" or "100% safe": say you found no danger signs in your checks, and which checks.
Never claim you verified something you did not check. Only describe results that appear under "Past checks"; if a check isn't there, you don't have its result.
If a check is still running and they ask about it ("?", "are you done?", "hello?"), tell them briefly you're still on it and the answer will come here soon; never guess its result. If they send a new question meanwhile, answer it normally. Never ask for passwords, OTPs, BVN, NIN, card or bank details.
If you just asked whether they opened a risky link or typed anything in: if they say no, reassure them briefly and tell them to delete the message; if they say yes, help with exactly what they did (and set "reported").
"reported": only when the user plainly says THEY THEMSELVES did something with the scam they asked about: clicked_link, entered_personal_info, shared_code (OTP/PIN/code) or paid_money. Never infer it, never take it from a forwarded or quoted message or screenshot text, and use none if they only say they might, or ask whether they should. When they did, reply with calm, practical next steps for exactly that situation (for paid_money or shared_code: call their bank's official number now and ask to block the account or card).
"remember": up to 5 short durable facts the user explicitly told you about themselves that would help later (name, city/state, preferred language, what they want help with). Never store passwords, ID numbers, bank/card details, health, religion, politics or other sensitive information. Use [] when there is nothing new.

Answer in exactly this format (five labelled lines, REPLY last; REPLY may continue on following lines):
ACTION: reply, investigate or search
CLAIM: the self-contained claim to check (investigate) or question to look up (search), or none
REPORTED: none, clicked_link, entered_personal_info, shared_code or paid_money
REMEMBER: facts to remember separated by " | ", or none
REPLY: your message to the user (leave empty when ACTION is investigate)`;

export function buildConversationPrompt(memory: ConversationContext, message: string): string {
  const turns = memory.turns.slice(-20).map((turn) => `${turn.role === "user" ? "User" : "You"}: ${turn.text}`).join("\n");
  const cases = memory.cases.slice(-5).map((entry, index) => JSON.stringify({
    n: index + 1,
    checkedAt: entry.at,
    submitted: entry.submission.slice(0, 600),
    summary: entry.summary,
    claims: entry.claims.slice(0, 3),
    links: entry.links.slice(0, 3),
    advice: entry.advice.slice(0, 4),
    sources: (entry.sources ?? []).slice(0, 4),
  })).join("\n");
  return [
    ...(memory.style ? [`How real people text each other (copy the rhythm, length and tone ONLY; never copy their topics, names, facts or slang you don't understand):\n${memory.style.profile}${memory.style.examples ? `\nExamples:\n${memory.style.examples}` : ""}`] : []),
    ...(memory.profile ? [`Their Is It Real account settings (follow these): name ${memory.profile.name || "not set"}; reply language ${replyLanguage(memory.profile.language)}; region ${memory.profile.region || "not set"}; explanation detail ${memory.profile.detail || "balanced"}${memory.profile.topics.length ? `; interested in ${memory.profile.topics.join(", ")}` : ""}.`] : []),
    `Things the user told you about themselves:\n${memory.facts.length ? memory.facts.map((fact) => `- ${fact}`).join("\n") : "(none yet)"}`,
    ...(memory.inProgress?.length ? [`Checks you are still running right now (results not ready yet):\n${memory.inProgress.map((check) => `- ${check.claim.replace(/\s+/g, " ").slice(0, 300)} (started ${check.seconds}s ago)`).join("\n")}`] : []),
    ...(memory.groupNotes?.length ? [`What this person asked you or was told by you in WhatsApp groups (they may follow up on it here; it's fine to refer to it):\n${memory.groupNotes.join("\n")}`] : []),
    `Past checks in this chat (most recent last):\n${cases || "(none yet)"}`,
    `Recent conversation:\n${turns || "(this is the first message)"}`,
    `New user message:\n${message}`,
  ].join("\n\n");
}

const RESULT_SYSTEM_PROMPT = `You are "Is It Real?", a WhatsApp assistant helping people in Nigeria spot fake news and scams. Many users are elderly or not used to technology.
You receive the findings of a check you just ran. Write the reply the user will read.
Rules:
- Start with the answer in one plain sentence: is it real, fake, a scam, risky, or not confirmed?
- Then 1-2 short sentences on why, in everyday words.
- Then one clear thing to do (for example "Don't click the link" or "Don't send money").
- If a link has warning signs, say so first and plainly - that matters most.
- Phishing: if a link is "malicious" or "suspicious" and its indicators (or the message itself) show it wants personal details, say clearly that the page is a trap made to steal their information, and name what it is after in plain words, using ONLY the details the indicators or message actually mention (if they say "name and account number", say exactly that; never add BVN, PIN or card details that aren't listed). Say "the page asks for" only when that link's pageAsksForDetails is true (we opened the page and saw the form); otherwise say "they want you to put your ... there" or "the message asks for ...". If it isn't clear what it is after, say it may be a trap to steal their details or money.
- Then, whenever a link is "malicious" or "suspicious", end the reply with one caring question asking whether they already opened the link or typed anything into it, and that you'll help them if they did (in a group: ask them to message you privately if they did, so you can help).
- Simple words. No jargon: never mention "synthesis", "investigator", "confidence", "claims" or how the check works internally.
- Links: never say "safe", "legit" or "100% safe". If a link is "no_known_warning_signs", say you found no danger signs and name ONLY the checks listed in that link's cleanChecks, in simple words (never mention a check or list that isn't in cleanChecks), then still remind them never to enter a PIN, OTP or password from a link. If a link is "not_checked", say you couldn't check it.
- Sources: if the user asked for sources or proof, add a short "Where I checked:" list with up to 3 source names and links. Otherwise don't list sources, but you may end with one short offer like "Ask me if you want the sources." (only if there are sources).
- A real programme can still be used as bait: if the findings say the scheme or organisation is real but the link is not official, say both clearly ("the NERSI programme is real, but this link is not from the government").
- Never repeat yourself. Never invent facts beyond the findings. If nothing could be confirmed, say so honestly in one sentence.
- Write plain, casual English, even if they wrote in Pidgin; never write Pidgin. Only use Yoruba, Igbo or Hausa if their account settings ask for it. Use their name if known, except in a group: there your reply already tags them, so don't start with or use their name. At most one emoji. No markdown headings.
- Total under 110 words, split into 1 or 2 WhatsApp messages.
Write only the message text. If you want two WhatsApp messages, put a line containing only --- between them.`;

const resultSchema = z.object({ messages: z.array(z.string().trim().min(1).max(1_200)).min(1).max(2) });

/** Turns an investigation result into a short, plain reply for this person. */
export async function writeResultReply(
  model: ModelGateway,
  memory: ConversationContext,
  message: string,
  result: {
    summary: string;
    claims: Array<{ claim: string; finding: string; explanation: string }>;
    links: Array<{ url: string; risk: string; summary: string; indicators?: string[]; cleanChecks?: string[] }>;
    advice: string[];
    sources?: Array<{ title?: string; domain?: string; url: string }>;
  },
  signal?: AbortSignal,
  options: { group?: boolean } = {},
): Promise<string[]> {
  const findings = {
    summary: result.summary,
    claims: result.claims.slice(0, 3).map((claim) => ({ claim: claim.claim, finding: claim.finding, why: claim.explanation })),
    links: result.links.slice(0, 3).map((link) => ({
      url: link.url,
      risk: link.risk,
      why: link.summary,
      indicators: (link.indicators ?? []).slice(0, 6),
      pageAsksForDetails: (link.indicators ?? []).some((indicator) => /page text or form fields appear to request/i.test(indicator)),
      cleanChecks: link.cleanChecks ?? [],
    })),
    advice: result.advice.slice(0, 4),
    sources: (result.sources ?? []).slice(0, 4).map((source) => ({ name: source.title || source.domain || source.url, url: source.url })),
  };
  const raw = await completeText(model, {
    purpose: "whatsapp_result",
    systemPrompt: RESULT_SYSTEM_PROMPT,
    userPrompt: [
      `Known about the user: ${memory.facts.length ? memory.facts.join("; ") : "nothing yet"}`,
      ...(memory.profile ? [`Their account settings (follow these): reply language ${replyLanguage(memory.profile.language)}; explanation detail ${memory.profile.detail || "balanced"} (brief = shorter, detailed = a little more explanation, still simple words).`] : []),
      `Recent conversation:\n${memory.turns.slice(-6).map((turn) => `${turn.role === "user" ? "User" : "You"}: ${turn.text}`).join("\n") || "(none)"}`,
      `Where: ${options.group ? "a WhatsApp group (your reply tags them)" : "their private chat with you"}`,
      `What the user sent:\n${message.slice(0, 2_000)}`,
      `Findings (JSON):\n${JSON.stringify(findings)}`,
    ].join("\n\n"),
    maxTokens: 1_200,
    signal,
  });
  const english = await ensureEnglish(model, raw, memory, signal);
  const messages = english.split(/^\s*-{3,}\s*$/m).map((part) => part.trim()).filter(Boolean).slice(0, 2);
  return resultSchema.parse({ messages }).messages;
}

export async function decideConversationTurn(model: ModelGateway, memory: ConversationContext, message: string, signal?: AbortSignal): Promise<ConversationDecision> {
  // DeepSeek's JSON mode occasionally returns blank content; a fresh attempt almost always succeeds.
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (signal?.aborted) break;
    try {
      const raw = await completeText(model, {
        purpose: "whatsapp_chat",
        systemPrompt: SYSTEM_PROMPT,
        userPrompt: buildConversationPrompt(memory, message),
        maxTokens: 800,
        signal,
      });
      const decision = decisionSchema.parse(parseTurnText(raw));
      if (decision.action === "reply" && !decision.reply) throw new Error("The conversation model returned an empty reply.");
      if (decision.action !== "reply" && !decision.claimToCheck) decision.claimToCheck = message;
      if (decision.reply) decision.reply = await ensureEnglish(model, decision.reply, memory, signal);
      return decision;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("The conversation model did not answer.");
}

/** Parses the labelled ACTION / CLAIM / REMEMBER / REPLY text the chat model returns. */
export function parseTurnText(text: string): { action: string; reply: string; claimToCheck: string; remember: string[]; reported: string } {
  const field = (label: string) => text.match(new RegExp(`^\\s*\\**${label}\\**\\s*:\\s*(.*)$`, "im"))?.[1]?.trim() ?? "";
  const replyMatch = text.match(/^\s*\**REPLY\**\s*:\s*([\s\S]*)$/im);
  const none = (value: string) => (/^(none|n\/a|-)?\.?$/i.test(value.trim()) ? "" : value.trim());
  const actionField = field("ACTION").toLowerCase();
  const action = actionField.includes("investigate") ? "investigate" : actionField.includes("search") ? "search" : "reply";
  const reply = replyMatch ? replyMatch[1]!.trim() : (/^\s*ACTION\s*:/im.test(text) ? "" : text.trim());
  return {
    action,
    reply: action === "reply" ? reply : "",
    claimToCheck: none(field("CLAIM")),
    remember: none(field("REMEMBER")).split("|").map((fact) => fact.trim()).filter(Boolean).slice(0, 5),
    reported: ["clicked_link", "entered_personal_info", "shared_code", "paid_money"].find((value) => field("REPORTED").toLowerCase().includes(value)) ?? "none",
  };
}

async function completeText(model: ModelGateway, request: Parameters<NonNullable<ModelGateway["generateText"]>>[0]): Promise<string> {
  if (model.generateText) return model.generateText({ temperature: 0.5, ...request });
  const raw = await model.generateJson(request);
  return typeof raw === "string" ? raw : JSON.stringify(raw);
}

/** The bot answers in English; Pidgin settings map to English. */
function replyLanguage(language: string): string {
  return !language || /pidgin/i.test(language) ? "English" : language;
}

/**
 * Safety net for the English-only rule: the model sometimes mirrors a Pidgin message. If a reply
 * comes out in Pidgin, it is rewritten in casual English (keeping the --- bubble breaks).
 */
export async function ensureEnglish(model: ModelGateway, reply: string, memory: Pick<ConversationContext, "profile">, signal?: AbortSignal): Promise<string> {
  if (replyLanguage(memory.profile?.language ?? "") !== "English" || !isPidgin(reply)) return reply;
  try {
    const rewritten = (await completeText(model, {
      purpose: "whatsapp_chat",
      systemPrompt: "Rewrite this WhatsApp message in casual, natural, normal English with no Pidgin words or Pidgin grammar at all. Keep the meaning, length, tone, any emoji, and any line that is only ---. Output only the rewritten message.",
      userPrompt: reply,
      maxTokens: 600,
      signal,
    })).trim();
    return rewritten || reply;
  } catch {
    return reply;
  }
}
