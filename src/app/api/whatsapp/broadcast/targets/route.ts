import { z } from "zod";

import { parseServiceRequest } from "@/lib/service-route";
import { serviceApiError } from "@/lib/service-bearer";
import { chatOwners } from "@/lib/whatsapp-chat-owners";

const requestSchema = z.object({ jids: z.array(z.string().trim().min(5).max(200)).max(5_000) }).strict();

export const runtime = "nodejs";

/** Of the chat ids the bot can see, only those Ava has actually talked to, one per person. */
export async function POST(request: Request): Promise<Response> {
  const body = await parseServiceRequest(request, requestSchema, 400_000);
  if (body instanceof Response) return body;
  const chosen = await chatOwners(body.jids);
  if (!chosen) return serviceApiError("LOOKUP_FAILED", "Chats could not be matched.", 502);
  return Response.json({ jids: [...chosen.values()] }, { headers: { "cache-control": "no-store" } });
}
