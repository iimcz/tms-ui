# AGENTS.md

UI for TMS (internal management system). A SPA that talks to the `tms-backend` API;
all pages except the login page require authentication.

Access by role:

- Administrator: all pages.
- Researcher: the Assistant (`/chat`) only.
- Other roles cannot sign in.

## Stack

- SvelteKit 2 + Svelte 5 (runes mode forced), TypeScript
- Skeleton v5 UI toolkit on Tailwind CSS v4 (plus `@tailwindcss/forms`), `dracula` theme
- ESLint (flat config) + Prettier (4-space, double quotes, no trailing commas,
  Tailwind class sorting via `prettier-plugin-tailwindcss`)

## Commands

```sh
npm run dev       # dev server; proxies /api to the backend (API_URL in .env)
npm run build
npm run lint      # eslint .
npm run format    # prettier --write .
npm run check     # svelte-check (type check)
npm run chat-stub # /api/chat stub server on :5240 (no backend needed); run the UI against it:
                  # PUBLIC_CHAT_MOCK=false API_URL=http://localhost:5240 npm run dev
```

**Before any git commit: run `npm run format`, `npm run lint` and `npm run check`, and
fix everything they report.** A commit must not be created while any of the three fails.

## Layout

- `src/lib/api.ts` — typed API client; attaches the bearer token, on a 401 refreshes once
  and retries, then redirects to /login
- `src/lib/auth.svelte.ts` — token state persisted to localStorage; login/refresh/logout;
  `roles`, `hasRole()` and `userId` from the access token
- `src/lib/config.ts` — `API_BASE` from `PUBLIC_API_URL`
- `src/lib/chat` — Assistant data layer: types, IndexedDB (`idb`), conversation store with
  tab sync, `/api/chat` client (`api.ts`), resource selection model. Design and phases:
  `CHAT_PLAN.md`. The Assistant uses the backend by default. Set `PUBLIC_CHAT_MOCK=true`
  to use the in-browser mock (`mock.ts`).
  Mock prompts with "slow", "queue", "error", "not ready" or "drop" play those scripts
  (`mock-turns.ts`). Mock turns survive a reload: their timeline is in localStorage.
  Mock pre-processing takes some seconds; a file or resource with "fail" in its name fails
  (`mock-sessions.ts`)
- `src/lib/chat/turns.svelte.ts` — runs assistant turns. It owns the live message, so a
  turn continues when the user opens another conversation
- `src/lib/chat/markdown.ts` — the only place that turns model output into HTML; always
  sanitize with DOMPurify
- `src/routes/(auth)/login` — the only unauthenticated page
- `src/routes/(app)` — dashboard shell (sidebar nav filtered by role); `/` redirects by role.
  Under `/chat` the shell fills the viewport and the sidebar also holds the conversation list
- `src/routes/(app)/(admin)` — Administrator-only pages (users, pcs); its layout redirects
  other roles to `/chat`
- `src/routes/(app)/chat` — the Assistant: empty state and conversation pages
- `src/lib/components` — shared components; the PCs page wizards (import game/kiosk, copy
  from PC) and the fan-out results table
- `src/lib/components/chat` — Assistant components

## Conventions

- SPA mode (`ssr = false`); the auth guard lives in `src/routes/(app)/+layout.svelte`, the
  role guard for admin pages in `src/routes/(app)/(admin)/+layout.svelte`. Both are for
  navigation only; the backend enforces access
- Chat records go to IndexedDB, which cannot clone Svelte proxies. Keep them in
  `$state.raw` or pass `$state.snapshot()` values
- Do not use `crypto.randomUUID()` or other secure-context-only APIs without a fallback: the
  UI can be served over plain HTTP. Use `newId()` from `src/lib/chat/ids.ts`
- The API client mirrors the backend's minimal APIs (camelCase JSON)
- Navigation uses `resolve()` from `$app/paths` for `goto()` and `href` (enforced by lint)
- Backend endpoint comes from `.env`: `API_URL` is the dev-proxy target, `PUBLIC_API_URL`
  is the browser-side base (empty = same origin). `.env` is gitignored; keep
  `.env.example` in sync
- Style with Skeleton utility classes (`btn`, `card`, `input`, `table`, `badge` +
  `preset-*`) instead of custom CSS
