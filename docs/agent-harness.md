# Investigation, memory, and portal

The repository contains a text-and-screenshot portal investigation path plus the original stateless harness endpoint. The portal authenticates with Supabase, saves each result to the account's private scope, and uses hybrid RAG retrieval for case follow-ups. The legacy endpoint remains useful for the WhatsApp bot and local stress harness; it does not save a user's case.

## Current portal path

1. The user signs in through Supabase Auth. New accounts receive a profile, personal memory scope, and owner membership from the database trigger.
2. `POST /api/cases` validates the authenticated user, accepts text or a PNG/JPEG/WebP screenshot up to 4 MB, asks DeepSeek Flash to transcribe screenshot text only, stores the original image as a Cloudinary `authenticated` asset, streams investigator progress, and saves the result, source evidence, graph nodes, and attachment reference to the private case.
3. `/portal` displays recent cases, preferences, accepted-contact invitations, and inbound family alerts. Case deletion removes the Cloudinary image before cascading its database records.
4. `/portal/cases/:caseId` can answer follow-ups from the saved result, recent conversation, and relevant personal-scope memories. Retrieval combines Postgres full-text search and pgvector similarity with reciprocal-rank fusion, then expands one graph hop. The model receives a compact set of dated records and source links rather than the whole memory graph.
5. Requests asking for current or changing information are told that the saved check is historical and need a new investigation. Link-risk and claim-verdict responses are never served from the semantic context cache.

`POST /api/investigations` is still the stateless bearer-token SSE endpoint. It runs the same investigation harness but has no account and does not write personal memory. The WhatsApp bot calls it over loopback from inside the Render Web Service.

## Scoped graph memory

Apply [`supabase/migrations/202612190001_initial_memory.sql`](../supabase/migrations/202612190001_initial_memory.sql) to the Supabase project before using the portal. It creates profiles, personal/family/group/community scope records, memberships, cases, messages, graph nodes and edges, private Cloudinary attachment references, one-time trusted-contact invitations, family alerts, and a private semantic context cache.

Important boundaries enforced by database policy:

- Case originals, OCR text, screenshot references, and case history are visible to their owner. The image bytes live in Cloudinary as authenticated assets; the database stores no public delivery URL. Group cases can be read by accepted group members. Family alerts have summary, source, advice, and reported-action fields and no original-message or screenshot field.
- Nodes carry a scope, owner, visibility, case, source provenance, recorded time, and valid-time fields. Only `shared_summary` nodes can be read by another accepted member; private nodes remain owner-only. Edges are readable only when both endpoints are visible to the caller.
- Community-scope retrieval checks the user's explicit `community_opt_in` setting. Community contributions and alert generation are not wired yet.
- Invitations store only a SHA-256 token digest, expire after seven days, and can be accepted only by a signed-in account with the invited email. The invited person chooses which alert types to receive. Sender preference and recipient consent must both be on.
- Alerts are delivered to the recipient's portal inbox. A separate reported-interaction alert is created only after the sender explicitly selects an action such as clicked, submitted information, shared a code, or paid money; the system does not infer it from forwarded text.
- The portal uses the signed-in user's Supabase client for personal data so RLS remains active. The server secret key is used only by the generic semantic context cache.
- Deleting a case removes its personal graph and conversation through cascading foreign keys.

Embeddings are optional for storage and retrieval. Without an embedding endpoint, records still persist and Postgres full-text retrieval remains available. Configure a compatible embeddings API to enable semantic retrieval. The first adapter expects an OpenAI-compatible request to the exact `EMBEDDING_API_URL` and 1,024-dimensional output; the default model name is `Qwen/Qwen3-Embedding-0.6B`. The provider/model is configurable so Qwen3 and BGE-M3 can be benchmarked on Nigerian English, Pidgin, and local-language examples.

## Semantic context cache

`POST /api/assistant/answers` is a separate, authenticated path for stable general product questions. It rejects claim checks, personal situations, URLs, and time-sensitive questions. A hit requires the same intent, current product-knowledge version, cosine similarity of at least `0.975` (database floor `0.96`), lexical overlap, and cached fact IDs that cover the current question. The shared cache stores only compact fact IDs and allowlisted generic topic anchors; it does not store generated answers, raw questions, or account IDs. Every request still gets a fresh model-written response from the matching canonical product facts, so one user's wording is never replayed to another.

Entries expire after 24 hours by default; `SEMANTIC_CONTEXT_CACHE_TTL_SECONDS` can lower the TTL but not exceed 24 hours. Changing the knowledge version invalidates prior contexts immediately. If the embedding endpoint or server-only cache credentials are unavailable, the endpoint generates a fresh answer without caching it. The classifier is deliberately narrow; an ineligible question should be submitted as a case instead.

## Supabase and local setup

1. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, and `NEXT_PUBLIC_SITE_URL` in `.env.local`.
2. Set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` in `.env.local`. Keep these server-only. Configure Cloudinary authenticated assets; the application requests `type=authenticated` for each screenshot.
3. Apply the SQL migration in Supabase SQL Editor or through the Supabase CLI (`supabase db push`).
4. In Supabase Auth, set the site URL and allow `/auth/confirm` and `/portal/accept-invitation` redirects. Configure confirmation email to return `token_hash` and `type` to `/auth/confirm`.
5. Set `DEEPSEEK_API_KEY`. Add `EMBEDDING_API_URL`, `EMBEDDING_API_KEY`, and a model that returns 1,024 floats per input to enable semantic retrieval and caching.
6. Run `npm run dev` and open `/portal/sign-in`.

## Local WhatsApp connection check

1. Add `DEEPSEEK_API_KEY`, Supabase server settings, and a random `INVESTIGATION_API_TOKEN` to `.env.local`. The API token protects both the stateless investigation endpoint and the WhatsApp product-answer endpoint.
2. Start the Next.js app with `npm run dev`.
3. In a second terminal run `npm run whatsapp:local`. Open `.baileys_auth/whatsapp-qr.html` in a browser and scan it from the spare WhatsApp account using **Linked devices**. The local-only page refreshes during pairing and removes the QR after connection; the session stays in the ignored `.baileys_auth/` directory.
4. Send a direct greeting to exercise the product-question semantic context path, or send a factual message/link to exercise the investigation harness and paced progress updates. Groups are checked only after a group admin sends `!isitreal on` (`off` stops, `status` reports); the bot then posts an in-group reply only for suspicious or malicious links. New messages are scanned every 15 seconds (`WHATSAPP_SCAN_INTERVAL_MS`). Image bytes are not processed yet; submit screenshots through the portal.
5. Stop the bot with Ctrl+C. Keep the terminal private while the QR is visible, and never share or commit the auth directory.

Keep `SUPABASE_SECRET_KEY`, `DEEPSEEK_API_KEY`, `EMBEDDING_API_KEY`, and `CLOUDINARY_API_SECRET` in server-only deployment settings. Never use a `NEXT_PUBLIC_` prefix for them.

## Remaining product slices

- Portal screenshot upload and text extraction, case attachment retention/deletion, email-bound trusted-contact invitations, recipient consent, portal inbox alerts, reported-interaction follow-up, and the conditional contact-email action are implemented in code; they still require the Supabase migration and live two-account/RLS verification.
- Email invitations are not sent automatically. The inviter copies or opens a draft for the one-time invite link. Alert delivery is currently in the recipient portal; WhatsApp delivery comes later.
- A local Baileys v6 connection harness is available for direct-message tests. It resolves WhatsApp Web's current protocol revision before connecting and falls back to Baileys' bundled revision if that lookup is unavailable. It checks admin-enabled groups for risky links, queues new messages into a 15-second scan, paces outbound replies, streams up to two investigation progress updates, and routes general product questions through the same semantic fact cache. In production it runs inside the Render Web Service (`npm run start:render`, health at `/healthz`). Screenshot media, portal account linking, cross-scope WhatsApp memory, and group-scoped case memory remain incomplete.
- The local worker uses Baileys' multi-file auth helper only for development. Never commit `.baileys_auth/` or include session files in a source bundle. Before a Render deployment, replace local file auth with durable protected storage, plan a secure one-time session transfer, and preserve one active session owner. Do not imitate or evade platform enforcement.
- Community signals are not contributed or broadcast yet. Report counts must never be treated as proof of a verdict.
- Account export and account-wide deletion UI are not implemented. Database foreign keys cascade a user's personal data when their Auth account is deleted.
- Fine-tuning remains later work after reviewed examples and evaluation.

## Existing investigation safety

- **Claim investigator:** extracts checkable claims and searches fact-check and newsroom coverage.
- **Official-source investigator:** searches topic-selected official domains and reports when it cannot verify an official announcement; silence is not proof of denial.
- **Link-risk investigator:** validates each redirect before fetching, checks readable page content and visible sensitive-data requests, and searches public abuse reporting.
- **Lead investigator:** compares specialists, uses only source IDs in the collected evidence, explains uncertainty, and gives proportionate advice.

The Nigerian search path first targets Dubawa, FactCheckHub, Africa Check, topic-matched official portals, and the trusted Nigerian newsrooms. These sources guide retrieval but do not trigger an automatic verdict. Link-risk results remain separate from claim truth. The fetcher rejects local/private destinations, unsafe redirects, nonstandard HTTPS ports, and oversized or slow responses; it never runs page scripts or submits forms.

## Endpoints

- `POST /api/cases`: authenticated portal case creation, SSE progress, and persistent private memory.
- `POST /api/cases/:caseId/messages`: authenticated, owner-only RAG follow-up.
- `POST /api/trusted-contact-invitations`: create a one-time invitation link for a named email address.
- `POST /api/trusted-contact-invitations/accept`: accept the invitation and record the recipient's alert consent.
- `POST /api/assistant/answers`: authenticated generic product answers with conservative semantic caching.
- `POST /api/investigations`: stateless bearer-token SSE investigation endpoint.

The existing stress harness exercises the stateless investigation handler with stubs. It does not cover live Supabase policies, cookie auth, embedding quality, portal behavior, cache-collision rates, or Render capacity.
