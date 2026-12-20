import { z } from "zod";

import { parseServiceRequest } from "@/lib/service-route";
import { ProactiveStore } from "@/memory/proactive-store";

const requestSchema = z.object({ id: z.string().uuid(), messageId: z.string().max(200).nullable(), ok: z.boolean() }).strict();

export const runtime = "nodejs";

/** Records that a Status post went out, with its WhatsApp message id so replies to it get its context. */
export async function POST(request: Request): Promise<Response> {
  const data = await parseServiceRequest(request, requestSchema, 1_000);
  if (data instanceof Response) return data;
  await new ProactiveStore().markPosted(data.id, data.messageId, data.ok);
  return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
}
