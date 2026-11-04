import { SvelteMap } from "svelte/reactivity";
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

    /** Loads the statuses now, and polls while an item is in pre-processing. */
    async watch(sessionId: string): Promise<void> {
        const timer = this.#timers.get(sessionId);
        if (timer) clearTimeout(timer);
        this.#timers.delete(sessionId);
        try {
            const { items } = await chatApi.getSession(sessionId);
            this.set(sessionId, items);
            if (!items.some((item) => item.status === "processing")) return;
        } catch (e) {
            // Phase 8 recovers a lost session; until then, try again later.
            console.warn("Cannot load the session status.", e);
        }
        this.#timers.set(
            sessionId,
            setTimeout(() => this.watch(sessionId), POLL_MS)
        );
    }

    stop(sessionId: string): void {
        const timer = this.#timers.get(sessionId);
        if (timer) clearTimeout(timer);
        this.#timers.delete(sessionId);
    }
}

export const processing = new ProcessingStore();
