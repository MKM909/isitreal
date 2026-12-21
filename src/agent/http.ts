import { timingSafeEqual } from "node:crypto";
import { z } from "zod";

import type { InvestigationInput, InvestigationProgressEvent, InvestigationResponse } from "./contracts";
import { runInvestigation, type InvestigationRunOptions } from "./investigation";

export type InvestigationRunner = (
  input: InvestigationInput,
  options?: InvestigationRunOptions,
) => Promise<InvestigationResponse>;

export interface InvestigationHandlerOptions {
  run?: InvestigationRunner;
  token?: string;
  nodeEnv?: string;
  maxBodyBytes?: number;
}

const requestSchema = z.object({
  text: z.string().trim().min(1).max(8_000),
  urls: z.array(z.string().url().max(2_000).refine(isHttpUrl, "Only HTTP and HTTPS links can be checked.")).max(8).optional(),
  language: z.string().trim().min(2).max(80).optional(),
  region: z.string().trim().min(2).max(80).optional(),
}).strict();

export function createInvestigationHandler(options: InvestigationHandlerOptions = {}) {
  const runner = options.run ?? runInvestigation;
  const token = options.token ?? process.env.INVESTIGATION_API_TOKEN;
  const nodeEnv = options.nodeEnv ?? process.env.NODE_ENV;
  const maxBodyBytes = options.maxBodyBytes ?? 12_000;

  return async function handleInvestigationRequest(request: Request): Promise<Response> {
    if (request.method !== "POST") {
      return Response.json({ error: "Use POST to submit an investigation." }, { status: 405, headers: { allow: "POST" } });
    }

    if (!token?.trim()) {
      if (nodeEnv === "production") {
        return Response.json({ error: "The investigation endpoint is not configured." }, { status: 503 });
      }
      if (!isLoopbackRequest(request)) {
        return Response.json({ error: "The investigation endpoint is only open to local development." }, { status: 401 });
      }
    } else if (!hasValidBearerToken(request, token)) {
      return Response.json({ error: "A valid bearer token is required." }, { status: 401 });
    }

    const declaredLength = Number(request.headers.get("content-length"));
    if (Number.isFinite(declaredLength) && declaredLength > maxBodyBytes) {
      return Response.json({ error: "The request is too large." }, { status: 413 });
    }

    let bodyText: string;
    try {
      bodyText = await readBodyLimited(request, maxBodyBytes);
    } catch (error) {
      if (error instanceof RequestTooLargeError) {
        return Response.json({ error: "The request is too large." }, { status: 413 });
      }
      return Response.json({ error: "The request body could not be read." }, { status: 400 });
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(bodyText) as unknown;
    } catch {
      return Response.json({ error: "Send a valid JSON request body." }, { status: 400 });
    }
    const parsedRequest = requestSchema.safeParse(parsedJson);
    if (!parsedRequest.success) {
      return Response.json({
        error: "The investigation request is invalid.",
        details: parsedRequest.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
      }, { status: 400 });
    }

    const abortController = new AbortController();
    const abortWithRequest = () => abortController.abort(request.signal.reason);
    if (request.signal.aborted) abortWithRequest();
    else request.signal.addEventListener("abort", abortWithRequest, { once: true });

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        let closed = false;
        const send = (eventName: string, data: unknown) => {
          if (closed) return;
          try {
            controller.enqueue(encoder.encode(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`));
          } catch {
            closed = true;
            abortController.abort(new Error("The client disconnected."));
          }
        };
        const finish = () => {
          if (closed) return;
          closed = true;
          try { controller.close(); } catch { /* The client may have disconnected. */ }
        };
        const onProgress = (event: InvestigationProgressEvent) => send("progress", event);

        void runner(parsedRequest.data, { signal: abortController.signal, onProgress })
          .then((result) => {
            send("result", result);
            finish();
          })
          .catch(() => {
            send("error", { error: "The investigation could not be completed. Please try again." });
            finish();
          })
          .finally(() => request.signal.removeEventListener("abort", abortWithRequest));
      },
      cancel(reason) {
        abortController.abort(reason ?? new Error("The client disconnected."));
        request.signal.removeEventListener("abort", abortWithRequest);
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        connection: "keep-alive",
        "x-accel-buffering": "no",
        vary: "authorization",
      },
    });
  };
}

function isHttpUrl(value: string): boolean {
  try {
    const protocol = new URL(value).protocol;
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

function isLoopbackRequest(request: Request): boolean {
  try {
    const hostname = new URL(request.url).hostname.toLowerCase();
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]" || hostname === "::1";
  } catch {
    return false;
  }
}

function hasValidBearerToken(request: Request, expectedToken: string): boolean {
  const match = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "");
  if (!match) return false;
  const expected = Buffer.from(expectedToken.trim());
  const received = Buffer.from(match[1]!.trim());
  const paddedReceived = Buffer.alloc(expected.length);
  received.copy(paddedReceived, 0, 0, expected.length);
  const matches = timingSafeEqual(expected, paddedReceived);
  return matches && received.length === expected.length;
}

class RequestTooLargeError extends Error {}

async function readBodyLimited(request: Request, maxBytes: number): Promise<string> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw new RequestTooLargeError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(body);
}
