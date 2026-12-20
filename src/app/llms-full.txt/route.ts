import { llmsFull, textResponse } from "@/lib/llms";

export const dynamic = "force-static";

export function GET(): Response {
  return textResponse(llmsFull());
}
