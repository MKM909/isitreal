export class HttpBodyError extends Error {
  constructor(readonly status: 400 | 413, message: string) {
    super(message);
    this.name = "HttpBodyError";
  }
}

export async function readJsonLimited(request: Request, maxBytes: number): Promise<unknown> {
  if (!request.body) throw new HttpBodyError(400, "Send a valid JSON request.");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new HttpBodyError(413, "The request is too large.");
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof HttpBodyError) throw error;
    throw new HttpBodyError(400, "The request body could not be read.");
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { throw new HttpBodyError(400, "Send valid UTF-8 JSON."); }
  try { return JSON.parse(text) as unknown; }
  catch { throw new HttpBodyError(400, "Send a valid JSON request."); }
}
