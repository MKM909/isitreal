export type WhatsAppWebVersion = [major: number, minor: number, revision: number];

export function selectWhatsAppWebVersion(result: unknown): {
  version: WhatsAppWebVersion;
  source: "live" | "bundled";
} {
  if (!isRecord(result) || !Array.isArray(result.version) || result.version.length !== 3
    || !result.version.every((part) => Number.isSafeInteger(part) && part >= 0)) {
    throw new Error("Baileys did not return a valid WhatsApp Web version.");
  }

  return {
    version: result.version as WhatsAppWebVersion,
    source: result.isLatest === true ? "live" : "bundled",
  };
}

function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === "object" && value !== null;
}
