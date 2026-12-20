# Security checklist

What Is It Real? does to stay safe, checked before launch. Based on the OWASP Top 10 for LLM
Applications, the OWASP SSRF and Next.js cheat sheets, and Supabase's production checklist.

Found a problem? Please report it privately to the maintainer instead of opening a public issue.

## Database (Supabase / SQL injection)

- [x] Row Level Security is on for every table in `public` (22 of 22).
- [x] Portal users can only read and change their own rows; policies check `auth.uid()`.
- [x] Bot-only tables (sessions, identities, files, Status, follow-ups) are closed to `anon` and `authenticated`.
- [x] `security definer` functions pin `search_path = ''` and are revoked from `public` and `anon`.
- [x] No raw SQL is built from user input: every query goes through the Supabase client with bound values.
  The one `.or()` filter uses database ids, never user text.
- [x] The secret (service role) key exists only on the server. Only the URL and the publishable key are public.
- [x] WhatsApp numbers are never stored: identities are keyed by a salted SHA-256 hash.

## Portal and API

- [x] Every `/api/whatsapp/*` route requires the server-to-server bearer token, compared in constant time.
- [x] Portal routes and server actions check the signed-in user themselves (not only in middleware),
  validate every input with zod, and scope every query to that user.
- [x] Request bodies are size-limited before they are read.
- [x] Sign-in redirects only go to paths on this site (no open redirects).
- [x] Link codes are random 6-digit, single-use, hashed, valid for 10 minutes,
  with a limit on wrong guesses per chat and overall.
- [x] Security headers on every page: HSTS, `nosniff`, `X-Frame-Options: DENY`, Referrer-Policy,
  Permissions-Policy, and a Content Security Policy.
- [x] Inline JSON-LD is escaped so it cannot close the script tag.

## Link checking (SSRF)

- [x] HTTPS only, port 443 only, no credentials in URLs, no `localhost` / `.local` / `.internal` hosts.
- [x] Every address a hostname resolves to must be public; the connection is pinned to the checked address
  (defeats DNS rebinding).
- [x] Redirects are followed by hand and every hop is checked again; limited to 5.
- [x] Time, size and redirect limits on every fetch. Pages are read as text, never executed.

## AI model (prompt injection and abuse)

- [x] Messages, forwarded text, pictures, search results and web pages are passed to the model as
  untrusted evidence, never as instructions.
- [x] The model can only choose from a fixed set of actions (reply, check, search, save/get file, ignore);
  it has no access to the database, other people's chats or the server.
- [x] Each chat only ever sees its own memory and files; saved files are never sent in groups.
- [x] Ava does not reveal her instructions, change her rules, or vouch for a link because a message or page says to.
- [x] Model output is validated against a schema and length-limited before it is sent.
- [x] Per-chat and overall rate limits, plus a cap on message length, so one person can't run up the
  model quota or cost.
- [x] Model API keys are sent in headers (never URLs) and rotate when one is rate limited.

## WhatsApp bot

- [x] Only group admins can turn group link checks on or off.
- [x] "forget me", linking and files work only in private chats.
- [x] Broadcasts can only be started from server configuration, never from a message.
- [x] Logs never print phone numbers, chat ids, message text or keys.

## Secrets and supply chain

- [x] `.env*`, `.baileys_auth/` and local tool config are git-ignored; no secrets in git history.
- [x] `npm audit --omit=dev`: 0 known vulnerabilities.
- [x] Secrets live in the hosting provider's environment settings.
