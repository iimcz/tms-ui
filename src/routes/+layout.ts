import { loadLocale } from "$lib/i18n";
import type { LayoutLoad } from "./$types";

// Auth tokens live in the browser (localStorage), so the app runs as a SPA.
export const ssr = false;

export const load: LayoutLoad = (event) => loadLocale(event);
