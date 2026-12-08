import { defineI18n } from "sveltekit-i18n/kit";
import cs from "./messages/cs.json";
import en from "./messages/en.json";

const localeCookie = "tms_locale";

function isLocale(value: string | undefined): value is "en" | "cs" {
    return value === "en" || value === "cs";
}

const kit = defineI18n(
    { translations: { cs, en }, fallbackLocale: "en" },
    {
        preferredLocale: () => {
            if (typeof document === "undefined") return;
            const locale = document.cookie
                .split("; ")
                .find((cookie) => cookie.startsWith(`${localeCookie}=`))
                ?.slice(localeCookie.length + 1);
            return isLocale(locale) ? locale : undefined;
        }
    }
);

export const { load: loadLocale, get: getI18n } = kit;

let clientI18n: ReturnType<typeof getI18n>;

export function useI18n(data: Parameters<typeof kit.use>[0]) {
    clientI18n = kit.use(data);
}

// The SPA initializes this instance in the root layout before browser services run.
export function getClientI18n() {
    return clientI18n;
}

export async function changeLocale(i18n: ReturnType<typeof getI18n>, locale: string) {
    if (!isLocale(locale)) return;
    document.cookie = `${localeCookie}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax`;
    await i18n.setLocale(locale);
}

export function translateKnown(i18n: ReturnType<typeof getI18n>, key: string, fallback: string) {
    return Object.hasOwn(en, key) ? i18n.t(key as keyof typeof en) : fallback;
}
