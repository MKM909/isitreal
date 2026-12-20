import type { z } from "zod";

import { HttpBodyError, readJsonLimited } from "./http-body";
import { isValidServiceBearer, serviceApiError } from "./service-bearer";

/** Checks the service token and parses the JSON body; returns the data, or the error Response to send. */
export async function parseServiceRequest<T extends z.ZodTypeAny>(request: Request, schema: T, maxBytes = 12_000): Promise<z.infer<T> | Response> {
  if (!isValidServiceBearer(request)) return serviceApiError("UNAUTHORIZED", "A valid service token is required.", 401);
  let body: unknown;
  try { body = await readJsonLimited(request, maxBytes); }
  catch (caught) {
    const error = caught instanceof HttpBodyError ? caught : new HttpBodyError(400, "Send a valid JSON request.");
    return serviceApiError(error.status === 413 ? "BODY_TOO_LARGE" : "INVALID_BODY", error.message, error.status);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return serviceApiError("VALIDATION_ERROR", `Invalid request: ${parsed.error.issues[0]?.path.join(".") || "body"}.`, 422);
  return parsed.data;
}
