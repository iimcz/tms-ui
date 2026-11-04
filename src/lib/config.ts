import { PUBLIC_API_URL, PUBLIC_CHAT_MOCK } from "$env/static/public";

/**
 * Base URL for backend API calls. Empty means same origin: the Vite dev server proxies
 * /api to the backend (see API_URL in .env), and in production nginx routes /api.
 */
export const API_BASE: string = PUBLIC_API_URL;

/** When true, the Assistant uses the in-browser mock instead of /api/chat. */
export const CHAT_MOCK: boolean = PUBLIC_CHAT_MOCK === "true";
