# AGENTS.md

Admin UI for TMS (internal management system). A SPA that talks to the `tms-backend` API;
all pages except the login page require authentication.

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
```

**Before any git commit: run `npm run format`, `npm run lint` and `npm run check`, and
fix everything they report.** A commit must not be created while any of the three fails.

## Layout

- `src/lib/api.ts` — typed API client; attaches the bearer token, on a 401 refreshes once
  and retries, then redirects to /login
- `src/lib/auth.svelte.ts` — token state persisted to localStorage; login/refresh/logout
- `src/lib/config.ts` — `API_BASE` from `PUBLIC_API_URL`
- `src/routes/(auth)/login` — the only unauthenticated page
- `src/routes/(app)` — dashboard shell (sidebar nav) plus subpages: users, packages, pcs

## Conventions

- SPA mode (`ssr = false`); the auth guard lives in `src/routes/(app)/+layout.svelte`
- The API client mirrors the backend's minimal APIs (camelCase JSON, string enums such as
  `"Visible"`/`"Hidden"`)
- Navigation uses `resolve()` from `$app/paths` for `goto()` and `href` (enforced by lint)
- Backend endpoint comes from `.env`: `API_URL` is the dev-proxy target, `PUBLIC_API_URL`
  is the browser-side base (empty = same origin). `.env` is gitignored; keep
  `.env.example` in sync
- The `pcs` page is intentionally empty — gRPC orchestration is not finalized
- Style with Skeleton utility classes (`btn`, `card`, `input`, `table`, `badge` +
  `preset-*`) instead of custom CSS
