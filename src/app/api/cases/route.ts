import { handleCreateCase } from "@/agent/cases-http";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(request: Request): Promise<Response> {
  return handleCreateCase(request);
}
