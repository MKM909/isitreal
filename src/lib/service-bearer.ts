import { timingSafeEqual } from "node:crypto";

/** True when the request carries the server-to-server INVESTIGATION_API_TOKEN bearer. */
export function isValidServiceBearer(request: Request): boolean {
  const expectedToken = process.env.INVESTIGATION_API_TOKEN?.trim();
  const match = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "");
  if (!expectedToken || !match) return false;
  const expected = Buffer.from(expectedToken);
  const received = Buffer.from(match[1]!.trim());
  const padded = Buffer.alloc(expected.length);
  received.copy(padded, 0, 0, expected.length);
  return timingSafeEqual(expected, padded) && received.length === expected.length;
}

export function serviceApiError(code: string, message: string, status: number): Response {
  return Response.json({ error: { code, message } }, { status, headers: { "cache-control": "no-store" } });
}
