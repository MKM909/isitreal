import { z } from "zod";

import { serviceApiError } from "@/lib/service-bearer";
import { parseServiceRequest } from "@/lib/service-route";
import { ProactiveStore } from "@/memory/proactive-store";

const requestSchema = z.object({}).strict();

export const runtime = "nodejs";

/** People who have DMed Ava, so the bot can save their numbers in her address book. */
export async function POST(request: Request): Promise<Response> {
  const data = await parseServiceRequest(request, requestSchema, 1_000);
  if (data instanceof Response) return data;
  try {
    const people = await new ProactiveStore().audienceSeen();
    return Response.json({ people }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("Status audience failed:", error instanceof Error ? error.message.slice(0, 200) : "unknown");
    return serviceApiError("AUDIENCE_FAILED", "The audience is not available right now.", 502);
  }
}
