export const MAX_DOCUMENT_BYTES = 15 * 1024 * 1024;
export const MAX_DOCUMENT_PAGES = 40;
export const MAX_DOCUMENT_IMAGES = 40;
export const MAX_DOCUMENT_CHARS = 24_000;
export const MAX_DOCUMENT_IMAGE_BYTES = 4 * 1024 * 1024;
export const MAX_DOCX_ARCHIVE_ENTRIES = 500;
export const MAX_DOCX_UNCOMPRESSED_BYTES = 64 * 1024 * 1024;
export const MAX_DOCX_ENTRY_BYTES = 16 * 1024 * 1024;

/** Bounds memory-heavy PDF/DOCX parsing and OCR work within one service process. */
export class DocumentReadLimiter {
  private active = 0;

  constructor(private readonly maxConcurrent = 2) {
    if (!Number.isInteger(maxConcurrent) || maxConcurrent < 1) throw new Error("maxConcurrent must be a positive integer");
  }

  tryAcquire(): (() => void) | null {
    if (this.active >= this.maxConcurrent) return null;
    this.active += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.active = Math.max(0, this.active - 1);
    };
  }
}

/** Runs request parsing and document work while holding a heavyweight-read slot. */
export async function withDocumentReadSlot<T>(
  limiter: DocumentReadLimiter,
  work: () => Promise<T>,
): Promise<{ acquired: false } | { acquired: true; value: T }> {
  const release = limiter.tryAcquire();
  if (!release) return { acquired: false };
  try {
    return { acquired: true, value: await work() };
  } finally {
    release();
  }
}
