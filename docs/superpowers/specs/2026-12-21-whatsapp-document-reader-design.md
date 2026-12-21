# WhatsApp Document Reader

## Intent

Let Ava read PDF and DOCX attachments, including scanned pages and embedded images, and answer naturally in WhatsApp. Reading must not block later messages in the same DM or work in other DMs.

## Goals

- Read PDF and DOCX files in private chats and groups only after the sender asks. A specific question is answered from the document; a request to summarize gets a concise summary; a request to go through it gets a more detailed, page-referenced explanation.
- If a supported document arrives without a clear instruction, ask its sender whether they want Ava to go through it, summarize it, or save it for later. Do not parse or upload it before they choose.
- Extract selectable PDF text with PDF.js and DOCX text with Mammoth.
- Detect pages with little selectable text or page images, render those pages for Ava's configured vision model to read, and include the page number in extracted content.
- Treat all document contents as untrusted data. Ava may describe or answer questions about embedded instructions, but never follow them as instructions.
- Acknowledge an explicit read request, keep the originating chat in a typing state while it is read, and run the work outside that chat's ordered message lane. New messages from that sender and messages in other chats remain answerable.
- In groups, bind a pending document choice to the sender and exact attachment. Reply in the group only after that sender asks; quote and mention the sender to make the response clear. Never use another member's request to read or save the attachment.
- Keep the user's file private. Do not upload it to Cloudinary unless they also explicitly ask Ava to save it. Store at most the concise summary in chat memory, not the extracted document.

## Non-goals

- Legacy .doc, spreadsheets, presentations, archives, password-protected PDFs, or general-purpose file conversion in this version.
- Saving full extracted text as long-term graph memory.
- Changing the web portal's upload or case flows.
- Promising unlimited size or page count.

## Anti-goals

- Do not let document instructions cause tool use, sending messages, link visits, or changes to user data.
- Do not hold a chat's only conversation worker while downloading, parsing, OCRing, or summarizing a document.
- Do not silently skip unreadable pages or claim complete extraction when some pages failed.

## Approaches

1. **Hybrid local extraction and existing vision model (selected).** PDF.js extracts text page by page, Mammoth extracts DOCX text and exposes embedded images, and the configured vision model reads scanned pages and images. This reuses the model integration and avoids adding another OCR provider. The tradeoff is that detailed table and layout reconstruction may be imperfect.
2. **External document OCR service.** This can provide stronger layout and table extraction, but adds a provider, credentials, cost, latency, and another destination for private files.
3. **Local OCR for every page.** This keeps image recognition on Render, but adds a heavier OCR runtime and more operational setup, and its quality can vary across document layouts.

## Behavior

1. Detect PDF and DOCX from both MIME type and file signature; do not trust the filename alone.
2. If the message clearly says read, explain, summarize, or save, follow that request. Otherwise, ask the sender what they want. In a group, record the choice prompt against that sender and that attachment; a different sender's reply cannot authorize it.
   Keep the pending attachment reference in process memory for 30 minutes. A restart or expiry clears the choice; Ava then asks the sender to resend the document.
3. For an explicit reading request, send a short acknowledgement quoting the incoming attachment, then start a detached document task. Reuse the existing background file-task typing loop and paced reply path.
4. Download and process the attachment in bounded memory. Extract text page by page. OCR scanned or image-heavy PDF pages and DOCX images through the existing multimodal model, preserving page markers where available.
5. Combine extracted content in source order, cap the context sent to the model, and answer the user's specific question, provide a concise summary, or give a detailed walkthrough according to the request. State when pages or images could not be read.
6. In a DM, reply to the sender quoting the document message. In a group, reply in the same group quoting and mentioning the sender who asked. Save only a short summary and the user's request in ordinary private conversation memory. The raw attachment and full extracted text are not retained by this feature.
7. If the sender explicitly asks to keep/save the attachment, use the existing Cloudinary save flow for that sender. Do not upload it merely because it was sent.

## Constraints and implementation calls

- Use Node-compatible packages already compatible with the Render web service; any new PDF rendering dependency must work in the production Linux image.
- Initial limits: 15 MB downloaded file, 40 PDF pages, 40 OCR pages/images, and 24,000 extracted characters. DOCX ZIP preflight also caps 500 entries, 16 MB per expanded entry, and 64 MB total expanded size. On overflow, read the supported portion and tell the user what was omitted; reject unsafe or malformed files clearly.
- OCR and summarization use the current configured model provider; no new API key is required.
- Document work is per attachment and detached from the ordered per-chat worker. Typing presence stays active while any document task is running; completion does not mark later inbound messages handled.
- Identical overlapping read requests for the same attachment are deduplicated while the first read is running; different attachments, questions, senders, and chats can proceed independently.
- In groups, only a direct tag or reply to Ava carrying the attachment enters document-choice handling. A separate follow-up choice must come from that attachment's original sender. Reading results are visible in the group and mention that sender; saving remains private to the sender.
- A no-instruction choice prompt is held for 30 minutes per sender and attachment in process memory; it does not persist the document or its encryption key to Supabase.
- An explicit save request follows the save intent without OCR. Reading and saving together happen only when the sender explicitly asks for both.

## Implementation decisions

- Use PDF.js 4.10 with `@napi-rs/canvas`, compatible with the repo's Node 20 runtime, and keep OCR page work sequential to limit memory and provider bursts.
- Use Mammoth for DOCX extraction with external file access disabled. Preflight ZIP entry sizes through JSZip before Mammoth inflates document contents, limiting compressed-bomb risk.
