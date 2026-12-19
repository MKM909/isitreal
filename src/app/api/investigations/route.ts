import { createInvestigationHandler } from "@/agent/http";

export const runtime = "nodejs";

const handleRequest = createInvestigationHandler();

export async function POST(request: Request): Promise<Response> {
  return handleRequest(request);
}
