/** What a portal server action reports back, so the UI can show a toast or an inline error. */
export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };
