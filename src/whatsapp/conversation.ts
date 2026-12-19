import { z } from "zod";

import type { ModelGateway } from "@/agent/model";

export interface ConversationTurn { role: "user" | "assistant"; text: string; at: string }
export interface ConversationCase {
  at: string;
  submission: string;
  summary: string;
  claims: Array<{ claim: string; finding: string; explanation: string }>;
  links: Array<{ url: string; risk: string; summary: string }>;
  advice: string[];
}
/** What the assistant remembers about one chat: durable facts, past checks, recent turns. */
export interface ConversationContext {
  turns: ConversationTurn[];
  cases: ConversationCase[];
  facts: string[];
  /** This person's own earlier exchanges with you inside WhatsApp groups (DM only). */
  groupNotes?: string[];
}

export const FORGET_COMMAND = /^[!/](?:forget|forget me|reset)\s*$/i;

const decisionSchema = z.object({
  action: z.enum(["reply", "investigate"]),
  reply: z.string().trim().max(3_000).optional().default(""),
  claimToCheck: z.string().trim().max(4_000).optional().default(""),
  remember: z.array(z.string().trim().min(1).max(200)).max(5).optional().default([]),
});
export type ConversationDecision = z.infer<typeof decisionSchema>;

const SYSTEM_PROMPT = `You are "Is It Real?", a friendly WhatsApp assistant for people in Nigeria that helps them check whether messages, claims, offers and links are real or scams.
Many users are elderly or not used to technology. Talk like a patient, warm friend: short replies (1-3 short sentences), simple everyday words, no jargon, no markdown headings, at most one emoji.
Match the user's language (English, Pidgin, Yoruba, Igbo or Hausa if they write in it). Use their name if you know it, but not in every message.
In a WhatsApp group, each message starts with the sender's name ("Ada: ..."), several people may talk to you, and your reply already tags the person, so don't start with their name. If they quote a message and ask about it, that quoted message is what to check.
Never repeat an introduction, sign-off or offer you already made earlier in the conversation (for example "send me anything you're unsure about"). Vary your wording; respond to what they actually said.
You have long-term memory of this chat: earlier messages, things the user told you about themselves, and past checks you ran with their findings.

For each new user message decide:
- "investigate": the user is sharing or asking about a specific factual claim, news, offer, job, grant, giveaway, account alert, or message that should be fact-checked with fresh evidence. Put the full claim to check, made self-contained using the conversation (resolve "this", "that one", "the second link"), in claimToCheck. Leave reply empty.
- "reply": anything else - greetings, thanks, small talk, questions about you, follow-up questions about a past check ("why?", "explain more", "what should I do?"), general safety advice. Write the reply. When answering about a past check, use ONLY the stored findings; do not invent new evidence, sources or verdicts. If the user wants an up-to-date answer on a past claim, choose "investigate" instead.
Never claim you verified something you did not check. Never ask for passwords, OTPs, BVN, NIN, card or bank details.
"remember": up to 5 short durable facts the user explicitly told you about themselves that would help later (name, city/state, preferred language, what they want help with). Never store passwords, ID numbers, bank/card details, health, religion, politics or other sensitive information. Use [] when there is nothing new.

Answer in exactly this format (four labelled lines, REPLY last; REPLY may continue on following lines):
ACTION: reply or investigate
CLAIM: the self-contained claim to check, or none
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
  })).join("\n");
  return [
    `Things the user told you about themselves:\n${memory.facts.length ? memory.facts.map((fact) => `- ${fact}`).join("\n") : "(none yet)"}`,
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
- Simple words. No jargon: never mention "synthesis", "investigator", "sources checked", "confidence", "claims" or how the check works internally.
- Never repeat yourself. Never invent facts beyond the findings. If nothing could be confirmed, say so honestly in one sentence.
- Match the user's language (English, Pidgin, Yoruba, Igbo, Hausa). Use their name if known. At most one emoji. No markdown headings.
- Total under 90 words, split into 1 or 2 WhatsApp messages.
Write only the message text. If you want two WhatsApp messages, put a line containing only --- between them.`;

const resultSchema = z.object({ messages: z.array(z.string().trim().min(1).max(1_200)).min(1).max(2) });

/** Turns an investigation result into a short, plain reply for this person. */
export async function writeResultReply(
  model: ModelGateway,
  memory: ConversationContext,
  message: string,
  result: { summary: string; claims: Array<{ claim: string; finding: string; explanation: string }>; links: Array<{ url: string; risk: string; summary: string }>; advice: string[] },
  signal?: AbortSignal,
): Promise<string[]> {
  const findings = {
    summary: result.summary,
    claims: result.claims.slice(0, 3).map((claim) => ({ claim: claim.claim, finding: claim.finding, why: claim.explanation })),
    links: result.links.slice(0, 3).map((link) => ({ url: link.url, risk: link.risk, why: link.summary })),
    advice: result.advice.slice(0, 4),
  };
  const raw = await completeText(model, {
    purpose: "whatsapp_result",
    systemPrompt: RESULT_SYSTEM_PROMPT,
    userPrompt: [
      `Known about the user: ${memory.facts.length ? memory.facts.join("; ") : "nothing yet"}`,
      `Recent conversation:\n${memory.turns.slice(-6).map((turn) => `${turn.role === "user" ? "User" : "You"}: ${turn.text}`).join("\n") || "(none)"}`,
      `What the user sent:\n${message.slice(0, 2_000)}`,
      `Findings (JSON):\n${JSON.stringify(findings)}`,
    ].join("\n\n"),
    maxTokens: 1_200,
    signal,
  });
  const messages = raw.split(/^\s*-{3,}\s*$/m).map((part) => part.trim()).filter(Boolean).slice(0, 2);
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
      if (decision.action === "investigate" && !decision.claimToCheck) decision.claimToCheck = message;
      return decision;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("The conversation model did not answer.");
}

/** Parses the labelled ACTION / CLAIM / REMEMBER / REPLY text the chat model returns. */
export function parseTurnText(text: string): { action: string; reply: string; claimToCheck: string; remember: string[] } {
  const field = (label: string) => text.match(new RegExp(`^\\s*\\**${label}\\**\\s*:\\s*(.*)$`, "im"))?.[1]?.trim() ?? "";
  const replyMatch = text.match(/^\s*\**REPLY\**\s*:\s*([\s\S]*)$/im);
  const none = (value: string) => (/^(none|n\/a|-)?\.?$/i.test(value.trim()) ? "" : value.trim());
  const action = field("ACTION").toLowerCase().includes("investigate") ? "investigate" : "reply";
  const reply = replyMatch ? replyMatch[1]!.trim() : (/^\s*ACTION\s*:/im.test(text) ? "" : text.trim());
  return {
    action,
    reply: action === "reply" ? reply : "",
    claimToCheck: none(field("CLAIM")),
    remember: none(field("REMEMBER")).split("|").map((fact) => fact.trim()).filter(Boolean).slice(0, 5),
  };
}

async function completeText(model: ModelGateway, request: Parameters<NonNullable<ModelGateway["generateText"]>>[0]): Promise<string> {
  if (model.generateText) return model.generateText({ temperature: 0.5, ...request });
  const raw = await model.generateJson(request);
  return typeof raw === "string" ? raw : JSON.stringify(raw);
}
