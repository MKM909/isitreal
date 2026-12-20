import { GeminiClient, geminiKeys } from "./gemini";
import { DeepSeekClient, type ModelGateway } from "./model";

/**
 * The model every route uses. Gemini (free AI Studio keys, rotated) whenever keys are configured;
 * DeepSeek only when there are no Gemini keys, or when MODEL_PROVIDER=deepseek is set on purpose.
 */
export type TextModel = ModelGateway & { generateText: NonNullable<ModelGateway["generateText"]> };

export function createModelClient(options: { timeoutMs?: number } = {}): TextModel {
  if (process.env.MODEL_PROVIDER?.trim().toLowerCase() !== "deepseek" && geminiKeys().length > 0) return new GeminiClient(options);
  return new DeepSeekClient(options);
}

export function isModelConfigured(): boolean {
  return geminiKeys().length > 0 || Boolean(process.env.DEEPSEEK_API_KEY?.trim());
}
