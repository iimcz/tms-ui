import { getClientI18n } from "$lib/i18n";
/**
 * Copies text to the clipboard. `navigator.clipboard` exists only in secure contexts, and the
 * UI can be served over plain HTTP, so fall back to a hidden text area.
 */
export async function copyText(text: string): Promise<void> {
    if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return;
    }
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    try {
        // Deprecated, but the only copy API outside secure contexts.
        if (!document.execCommand("copy")) throw new Error(getClientI18n().t("chat.copyBlocked"));
    } finally {
        area.remove();
    }
}
