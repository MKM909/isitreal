# Is It Real?

An AI investigation agent for messages, screenshots, links, and public claims. It explains what it checked, where it looked, how sure it is, and what the user can do next.

## Project shape

This is one TypeScript/Next.js codebase for the portal and the agent harness.

- **Vercel:** Next.js landing page and, as it is built, the user portal.
- **Render:** A separate long-running worker process for Baileys and agent orchestration, from this same repository.
- **Supabase:** User accounts and persistent investigation memory. The graph memory will use Postgres tables for nodes and edges, with `pgvector` for semantic retrieval.
- **DeepSeek:** The reasoning model used by the investigation harness.

The root landing page remains the supplied reference design copied as-is, before product adaptation. It still has the reference product's copy, branding, assets, and links. The new portal foundation is separate at `/portal` so the reference landing page stays untouched.

## Local setup

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). For the portal, first configure Supabase and apply [`supabase/migrations/202612190001_initial_memory.sql`](supabase/migrations/202612190001_initial_memory.sql), then open `/portal/sign-in`.

See [`docs/agent-harness.md`](docs/agent-harness.md) for setup steps, current endpoint behavior, memory boundaries, and features that are not connected yet.

Keep `.env.local` out of Git. Supabase secret keys and the DeepSeek API key belong only in server-side or Render environment settings; they must never use a `NEXT_PUBLIC_` prefix.

## Deployment direction

Connect this repository to Vercel as a Next.js project. Connect the same repository to Render later as a Background Worker, with its own build/start commands and server-only environment variables. The portal case API and current agent routes run in Next.js; the Baileys socket will run in the Render worker, not inside a Next.js request handler.
