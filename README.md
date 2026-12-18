# Is It Real?

An AI investigation agent for messages, screenshots, links, and public claims. It explains what it checked, where it looked, how sure it is, and what the user can do next.

## Project shape

This is one TypeScript/Next.js codebase for the portal and the agent harness.

- **Vercel:** Next.js landing page and, as it is built, the user portal.
- **Render:** A separate long-running worker process for Baileys and agent orchestration, from this same repository.
- **Supabase:** User accounts and persistent investigation memory. The graph memory will use Postgres tables for nodes and edges, with `pgvector` for semantic retrieval.
- **DeepSeek:** The reasoning model used by the investigation harness.

The current starter contains the reference project's landing page code copied as-is, before product adaptation, plus shared TypeScript contracts. This means the landing page still has the reference product's copy, branding, assets, and links. The WhatsApp worker and memory integration are the next implementation slices; the repository does not yet connect to external services.

## Local setup

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Landing-page links currently remain exactly as they are in the reference page and will be adapted in a later pass.

Keep `.env.local` out of Git. Supabase secret keys and the DeepSeek API key belong only in server-side or Render environment settings; they must never use a `NEXT_PUBLIC_` prefix.

## Deployment direction

Connect this repository to Vercel as a Next.js project. Connect the same repository to Render later as a Background Worker, with its own build/start commands and server-only environment variables. The Baileys socket will run in the Render worker, not inside a Next.js request handler.
