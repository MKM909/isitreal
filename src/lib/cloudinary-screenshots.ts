export interface UploadedScreenshot {
  publicId: string;
  byteSize: number;
}

interface CloudinaryOptions {
  cloudName?: string;
  apiKey?: string;
  apiSecret?: string;
  fetchImpl?: typeof fetch;
}

export class CloudinaryScreenshotStore {
  private readonly cloudName: string;
  private readonly apiKey: string;
  private readonly apiSecret: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: CloudinaryOptions = {}) {
    this.cloudName = (options.cloudName ?? process.env.CLOUDINARY_CLOUD_NAME ?? "").trim();
    this.apiKey = (options.apiKey ?? process.env.CLOUDINARY_API_KEY ?? "").trim();
    this.apiSecret = (options.apiSecret ?? process.env.CLOUDINARY_API_SECRET ?? "").trim();
    this.fetchImpl = options.fetchImpl ?? fetch;
    if (!/^[a-zA-Z0-9_-]+$/.test(this.cloudName) || !this.apiKey || !this.apiSecret) {
      throw new CloudinaryConfigurationError();
    }
  }

  async upload(bytes: Uint8Array, mimeType: string, publicId: string): Promise<UploadedScreenshot> {
    const form = new FormData();
    form.append("file", new Blob([Uint8Array.from(bytes)], { type: mimeType }), "screenshot");
    form.append("type", "authenticated");
    form.append("public_id", publicId);
    form.append("overwrite", "false");
    form.append("unique_filename", "false");

    const response = await this.fetchImpl(this.endpoint("upload"), {
      method: "POST",
      headers: this.headers(),
      body: form,
      signal: AbortSignal.timeout(30_000),
    });
    const body = await parseCloudinaryResponse(response);
    if (typeof body.public_id !== "string" || body.public_id !== publicId || typeof body.bytes !== "number") {
      throw new Error("Cloudinary returned unexpected screenshot metadata.");
    }
    if (body.type !== "authenticated") {
      await this.delete(body.public_id).catch(() => undefined);
      throw new Error("Cloudinary did not store the screenshot as an authenticated asset.");
    }
    return { publicId: body.public_id, byteSize: body.bytes };
  }

  async delete(publicId: string): Promise<void> {
    if (!/^isitreal\/[a-f0-9-]{36}\/[a-f0-9-]{36}$/.test(publicId)) {
      throw new Error("The screenshot asset identifier is invalid.");
    }
    const form = new FormData();
    form.append("public_id", publicId);
    form.append("type", "authenticated");
    form.append("invalidate", "true");

    const response = await this.fetchImpl(this.endpoint("destroy"), {
      method: "POST",
      headers: this.headers(),
      body: form,
      signal: AbortSignal.timeout(20_000),
    });
    const body = await parseCloudinaryResponse(response);
    if (body.result !== "ok" && body.result !== "not found") {
      throw new Error("Cloudinary did not confirm screenshot deletion.");
    }
  }

  private endpoint(action: "upload" | "destroy"): string {
    return `https://api.cloudinary.com/v1_1/${encodeURIComponent(this.cloudName)}/image/${action}`;
  }

  private headers(): HeadersInit {
    return { authorization: `Basic ${Buffer.from(`${this.apiKey}:${this.apiSecret}`).toString("base64")}` };
  }
}

export class CloudinaryConfigurationError extends Error {
  constructor() {
    super("Private screenshot storage is not configured.");
    this.name = "CloudinaryConfigurationError";
  }
}

async function parseCloudinaryResponse(response: Response): Promise<Record<string, unknown>> {
  const body = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) {
    // Do not expose provider response bodies, which may contain account or upload metadata.
    throw new Error(`Cloudinary returned HTTP ${response.status}.`);
  }
  return body;
}
