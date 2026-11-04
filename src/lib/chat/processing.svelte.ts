import { SvelteMap } from "svelte/reactivity";
import { ApiError } from "$lib/api";
import { chatApi } from "./api";
import type { ItemStatus } from "./types";

/** Poll interval while an item is in pre-processing (CHAT_PLAN.md §2.4). */
const POLL_MS = 3000;

/**
 * Pre-processing state of the resources and documents of chat sessions. Not stored: it
 * comes from the server and lives in memory.
 */
class ProcessingStore {
    /** Item statuses by session id, then by item key. */
    readonly #sessions = new SvelteMap<string, SvelteMap<string, ItemStatus>>();
    readonly #timers = new Map<string, ReturnType<typeof setTimeout>>();
    /** Called when the server does not know the session any more (§2.5). */
    readonly #onMissing = new Map<string, () => void>();

    status(sessionId: string | null, key: string): ItemStatus | undefined {
        return sessionId ? this.#sessions.get(sessionId)?.get(key) : undefined;
    }

    /** Records statuses that a server reply carried, for example after an upload. */
    set(sessionId: string, items: ItemStatus[]): void {
        let session = this.#sessions.get(sessionId);
        if (!session) {
            session = new SvelteMap();
            this.#sessions.set(sessionId, session);
        }
        for (const item of items) session.set(item.key, item);
    }

    /**
     * Loads the statuses now, and polls while an item is in pre-processing. `onMissing` runs
     * when the server lost the session; a later call without it keeps the earlier one.
     */
    async watch(sessionId: string, onMissing?: () => void): Promise<void> {
        if (onMissing) this.#onMissing.set(sessionId, onMissing);
        const timer = this.#timers.get(sessionId);
        if (timer) clearTimeout(timer);
        this.#timers.delete(sessionId);
        try {
            const { items } = await chatApi.getSession(sessionId);
            this.set(sessionId, items);
            if (!items.some((item) => item.status === "processing")) return;
        } catch (e) {
            if (e instanceof ApiError && e.status === 404) {
                this.#onMissing.get(sessionId)?.();
                return;
            }
            console.warn("Cannot load the session status.", e);
        }
        this.#timers.set(
            sessionId,
            setTimeout(() => this.watch(sessionId), POLL_MS)
        );
    }

    stop(sessionId: string): void {
        this.#onMissing.delete(sessionId);
        const timer = this.#timers.get(sessionId);
        if (timer) clearTimeout(timer);
        this.#timers.delete(sessionId);
    }
}

export const processing = new ProcessingStore();
