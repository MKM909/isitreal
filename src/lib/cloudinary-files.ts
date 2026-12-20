import { createHash } from "node:crypto";

import { CloudinaryConfigurationError } from "./cloudinary-screenshots";

export type CloudinaryResourceType = "image" | "video" | "raw";

export interface StoredFile {
  publicId: string;
  resourceType: CloudinaryResourceType;
  format: string;
  bytes: number;
}

export interface CloudinaryUploadTicket {
  uploadUrl: string;
  resourceType: CloudinaryResourceType;
  fields: Record<string, string>;
}

/**
 * Private file storage for things people ask the WhatsApp bot to keep. Files are uploaded as
 * Cloudinary "authenticated" assets (no public URL) and read back through the signed download API.
 */
export class CloudinaryFileStore {
  private readonly cloudName: string;
  private readonly apiKey: string;
  private readonly apiSecret: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: { cloudName?: string; apiKey?: string; apiSecret?: string; fetchImpl?: typeof fetch; now?: () => number } = {}) {
    this.cloudName = (options.cloudName ?? process.env.CLOUDINARY_CLOUD_NAME ?? "").trim();
    this.apiKey = (options.apiKey ?? process.env.CLOUDINARY_API_KEY ?? "").trim();
    this.apiSecret = (options.apiSecret ?? process.env.CLOUDINARY_API_SECRET ?? "").trim();
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.now = options.now ?? Date.now;
    if (!/^[a-zA-Z0-9_-]+$/.test(this.cloudName) || !this.apiKey || !this.apiSecret) throw new CloudinaryConfigurationError();
  }

  private readonly now: () => number;

  /** Lets the trusted WhatsApp worker upload bytes straight to Cloudinary without exposing the API secret. */
  signedUpload(publicId: string, mimeType: string): CloudinaryUploadTicket {
    if (!/^[a-zA-Z0-9_./-]+$/.test(publicId) || publicId.includes("..")) throw new Error("The Cloudinary public ID is invalid.");
    const resourceType = resourceTypeFor(mimeType);
    const params = {
      overwrite: "false",
      public_id: publicId,
      timestamp: String(Math.floor(this.now() / 1_000)),
      type: "authenticated",
      unique_filename: "false",
    };
    return {
      uploadUrl: `${this.base()}/${resourceType}/upload`,
      resourceType,
      fields: { ...params, api_key: this.apiKey, signature: this.sign(params) },
    };
  }

  async upload(bytes: Uint8Array, mimeType: string, publicId: string, fileName = "file"): Promise<StoredFile> {
    const resourceType = resourceTypeFor(mimeType);
    const form = new FormData();
    form.append("file", new Blob([Uint8Array.from(bytes)], { type: mimeType }), fileName);
    form.append("type", "authenticated");
    form.append("public_id", publicId);
    form.append("overwrite", "false");
    form.append("unique_filename", "false");
    const response = await this.fetchImpl(`${this.base()}/${resourceType}/upload`, {
      method: "POST",
      headers: { authorization: `Basic ${Buffer.from(`${this.apiKey}:${this.apiSecret}`).toString("base64")}` },
      body: form,
      signal: AbortSignal.timeout(60_000),
    });
    const body = await response.json().catch(() => ({})) as Record<string, unknown>;
    if (!response.ok) throw new Error(`Cloudinary upload returned HTTP ${response.status}.`);
    if (typeof body.public_id !== "string" || body.type !== "authenticated") throw new Error("Cloudinary did not store the file privately.");
    return {
      publicId: body.public_id,
      resourceType,
      format: typeof body.format === "string" ? body.format : "",
      bytes: typeof body.bytes === "number" ? body.bytes : bytes.byteLength,
    };
  }

  /** A short-lived signed link that downloads one private file. */
  downloadUrl(file: Pick<StoredFile, "publicId" | "resourceType" | "format">, ttlSeconds = 300): string {
    const timestamp = Math.floor(this.now() / 1_000);
    const rawExtension = file.resourceType === "raw" ? /\.([a-z0-9]{1,10})$/i.exec(file.publicId)?.[1] : undefined;
    const params: Record<string, string> = {
      public_id: file.publicId,
      type: "authenticated",
      timestamp: String(timestamp),
      expires_at: String(timestamp + ttlSeconds),
      ...((file.format || rawExtension) ? { format: file.format || rawExtension! } : {}),
    };
    const query = new URLSearchParams({ ...params, api_key: this.apiKey, signature: this.sign(params) });
    return `${this.base()}/${file.resourceType}/download?${query.toString()}`;
  }

  async download(file: Pick<StoredFile, "publicId" | "resourceType" | "format">, maxBytes = 16 * 1024 * 1024): Promise<Uint8Array> {
    const response = await this.fetchImpl(this.downloadUrl(file), { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`Cloudinary download returned HTTP ${response.status}.`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > maxBytes) throw new Error("The stored file is too large to send.");
    return bytes;
  }

  async delete(file: Pick<StoredFile, "publicId" | "resourceType">): Promise<void> {
    const timestamp = String(Math.floor(this.now() / 1_000));
    const params = { public_id: file.publicId, type: "authenticated", invalidate: "true", timestamp };
    const form = new FormData();
    for (const [key, value] of Object.entries({ ...params, api_key: this.apiKey, signature: this.sign(params) })) form.append(key, value);
    const response = await this.fetchImpl(`${this.base()}/${file.resourceType}/destroy`, { method: "POST", body: form, signal: AbortSignal.timeout(20_000) });
    const body = await response.json().catch(() => ({})) as Record<string, unknown>;
    if (!response.ok || (body.result !== "ok" && body.result !== "not found")) throw new Error("Cloudinary did not confirm the deletion.");
  }

  /** Cloudinary's request signature: sorted key=value pairs joined by &, plus the secret, SHA-1. */
  sign(params: Record<string, string>): string {
    const payload = Object.keys(params).sort().map((key) => `${key}=${params[key]}`).join("&");
    return createHash("sha1").update(`${payload}${this.apiSecret}`).digest("hex");
  }

  private base(): string {
    return `https://api.cloudinary.com/v1_1/${encodeURIComponent(this.cloudName)}`;
  }
}

export function resourceTypeFor(mimeType: string): CloudinaryResourceType {
  if (/^image\//i.test(mimeType) && !/svg|heic|heif/i.test(mimeType)) return "image";
  if (/^(video|audio)\//i.test(mimeType)) return "video"; // Cloudinary keeps audio under "video"
  return "raw";
}
