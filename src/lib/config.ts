import { PUBLIC_API_URL } from "$env/static/public";

/**
 * Base URL for backend API calls. Empty means same origin: the Vite dev server proxies
 * /api to the backend (see API_URL in .env), and in production nginx routes /api.
 */
export const API_BASE: string = PUBLIC_API_URL;
