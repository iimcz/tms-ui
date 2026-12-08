import { getClientI18n } from "$lib/i18n";
import { goto } from "$app/navigation";
import { resolve } from "$app/paths";
import { conversations } from "./conversations.svelte";
import type { AssistantMessage } from "./types";

// Browser notifications for finished turns (CHAT_PLAN.md §2.12). The Notification API
// exists only in secure contexts; on plain HTTP these functions do nothing.

/** Ask for the permission only after a turn runs this long, not on the first message. */
const PERMISSION_DELAY_MS = 60_000;

function supported(): boolean {
    return typeof Notification !== "undefined" && window.isSecureContext;
}

/** Asks for the notification permission when the turn still runs after one minute. */
export function scheduleNotificationPermission(startedAt: string, signal: AbortSignal): void {
    if (!supported() || Notification.permission !== "default") return;
    const wait = Math.max(0, Date.parse(startedAt) + PERMISSION_DELAY_MS - Date.now());
    const timer = setTimeout(() => {
        // Some browsers allow the prompt only after a user action; then nothing happens.
        Notification.requestPermission().catch(() => {});
    }, wait);
    signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
}

/** Shows a notification when a turn ends while the tab is hidden. */
export function notifyTurnFinished(message: AssistantMessage): void {
    if (!supported() || Notification.permission !== "granted" || !document.hidden) return;
    if (message.status !== "done" && message.status !== "error" && message.status !== "lost") {
        return;
    }
    const title =
        conversations.get(message.conversationId)?.title ?? getClientI18n().t("nav.assistant");
    const notification = new Notification(title, {
        body:
            message.status === "done"
                ? getClientI18n().t("chat.answerReady")
                : getClientI18n().t("chat.answerFailed"),
        tag: message.id
    });
    notification.onclick = () => {
        window.focus();
        goto(resolve(`/chat/${message.conversationId}`));
        notification.close();
    };
}
