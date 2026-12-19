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
You talk naturally like a helpful friend: short WhatsApp-style replies, plain English (match the user's language or Pidgin if they use it), no markdown headings.
You have long-term memory of this chat: earlier messages, things the user told you about themselves, and past checks you ran with their findings.

For each new user message decide:
- "investigate": the user is sharing or asking about a specific factual claim, news, offer, job, grant, giveaway, account alert, or message that should be fact-checked with fresh evidence. Put the full claim to check, made self-contained using the conversation (resolve "this", "that one", "the second link"), in claimToCheck. Leave reply empty.
- "reply": anything else - greetings, thanks, small talk, questions about you, follow-up questions about a past check ("why?", "explain more", "what should I do?"), general safety advice. Write the reply. When answering about a past check, use ONLY the stored findings; do not invent new evidence, sources or verdicts. If the user wants an up-to-date answer on a past claim, choose "investigate" instead.
Never claim you verified something you did not check. Never ask for passwords, OTPs, BVN, NIN, card or bank details.
"remember": up to 5 short durable facts the user explicitly told you about themselves that would help later (name, city/state, preferred language, what they want help with). Never store passwords, ID numbers, bank/card details, health, religion, politics or other sensitive information. Use [] when there is nothing new.

Return JSON: {"action": "reply"|"investigate", "reply": string, "claimToCheck": string, "remember": string[]}
Example: {"action": "reply", "reply": "You're welcome! Send me anything that looks suspicious.", "claimToCheck": "", "remember": []}`;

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
    `Past checks in this chat (most recent last):\n${cases || "(none yet)"}`,
    `Recent conversation:\n${turns || "(this is the first message)"}`,
    `New user message:\n${message}`,
  ].join("\n\n");
}

export async function decideConversationTurn(model: ModelGateway, memory: ConversationContext, message: string, signal?: AbortSignal): Promise<ConversationDecision> {
  // DeepSeek's JSON mode occasionally returns blank content; a fresh attempt almost always succeeds.
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (signal?.aborted) break;
    try {
      const raw = await model.generateJson({
        purpose: "whatsapp_chat",
        systemPrompt: SYSTEM_PROMPT,
        userPrompt: buildConversationPrompt(memory, message),
        maxTokens: 1_600,
        signal,
      });
      const decision = decisionSchema.parse(raw);
      if (decision.action === "reply" && !decision.reply) throw new Error("The conversation model returned an empty reply.");
      if (decision.action === "investigate" && !decision.claimToCheck) decision.claimToCheck = message;
      return decision;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("The conversation model did not answer.");
}
