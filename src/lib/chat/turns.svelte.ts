import { SvelteMap } from "svelte/reactivity";
import { chatApi } from "./api";
import { conversations } from "./conversations.svelte";
import { newId } from "./ids";
import { applyEvent, historyForModel, loadMessages } from "./messages";
import { ensureSession } from "./session";
import type { AssistantMessage, ChatMessage, UserMessage } from "./types";

/** IndexedDB write interval for a running turn. Each text delta would be too many writes. */
const PERSIST_INTERVAL_MS = 500;

interface ActiveTurn {
    sessionId: string | null;
    controller: AbortController;
    persistTimer: ReturnType<typeof setTimeout> | null;
}

/**
 * Runs assistant turns. A turn continues when the user opens a different conversation, so
 * this service, not the page, owns it.
 */
class TurnService {
    /** The live assistant message of each running turn, by conversation id. */
    readonly live = new SvelteMap<string, AssistantMessage>();
    readonly #active = new Map<string, ActiveTurn>();

    isRunning(conversationId: string): boolean {
        return this.live.has(conversationId);
    }

    async send(conversationId: string, text: string): Promise<void> {
        if (this.isRunning(conversationId)) return;
        const message: UserMessage = {
            id: newId(),
            conversationId,
            role: "user",
            text,
            images: [],
            documents: [],
            resources: [],
            createdAt: new Date().toISOString()
        };
        await this.#save(message);
        await conversations.touch(conversationId, {});
        await this.#run(conversationId);
    }

    /** Replaces an assistant message with a new answer. Also used to retry a failed turn. */
    async regenerate(message: AssistantMessage): Promise<void> {
        if (this.isRunning(message.conversationId)) return;
        await conversations.db.delete("messages", message.id);
        conversations.notifyMessagesChanged(message.conversationId);
        await this.#run(message.conversationId);
    }

    async stop(conversationId: string): Promise<void> {
        const active = this.#active.get(conversationId);
        const message = this.live.get(conversationId);
        if (!active || !message) return;
        active.controller.abort();
        if (active.sessionId && message.turnId) {
            await chatApi.cancelTurn(active.sessionId, message.turnId).catch(() => {});
        }
    }

    async #run(conversationId: string): Promise<void> {
        const conversation = conversations.get(conversationId);
        if (!conversation) return;
        const history = historyForModel(await loadMessages(conversations.db, conversationId));

        let message: AssistantMessage = {
            id: newId(),
            conversationId,
            role: "assistant",
            steps: [],
            sources: [],
            turnId: null,
            lastEventSeq: 0,
            autonomyLevel: conversation.autonomyLevel,
            status: "queued",
            createdAt: after(history.at(-1)?.createdAt)
        };
        const active: ActiveTurn = {
            sessionId: null,
            controller: new AbortController(),
            persistTimer: null
        };
        this.#active.set(conversationId, active);
        this.live.set(conversationId, message);
        await this.#save(message);

        try {
            active.sessionId = await ensureSession(conversationId);
            const { turnId } = await chatApi.startTurn(active.sessionId, {
                autonomyLevel: conversation.autonomyLevel,
                resources: [...conversation.resources, ...conversation.pinnedResources],
                documentIds: conversation.pinnedDocuments.flatMap((document) =>
                    document.documentId ? [document.documentId] : []
                ),
                messages: history
            });
            message = { ...message, turnId };
            this.#update(conversationId, message, true);

            for await (const event of chatApi.turnEvents(
                active.sessionId,
                turnId,
                message.lastEventSeq,
                active.controller.signal
            )) {
                if (event.seq <= message.lastEventSeq) continue;
                message = { ...applyEvent(message, event), lastEventSeq: event.seq };
                if (event.type === "usage") {
                    await conversations.touch(conversationId, {
                        lastUsage: {
                            promptTokens: event.promptTokens,
                            completionTokens: event.completionTokens,
                            contextWindow: event.contextWindow
                        }
                    });
                }
                this.#update(conversationId, message, false);
                if (event.type === "done" || event.type === "error") break;
            }

            if (active.controller.signal.aborted) {
                message = { ...message, status: "stopped" };
            } else if (message.status === "queued" || message.status === "running") {
                // Phase 4 reconnects here instead (CHAT_PLAN.md §2.12).
                message = {
                    ...message,
                    status: "error",
                    error: "The connection closed before the answer was complete."
                };
            }
        } catch (e) {
            message = active.controller.signal.aborted
                ? { ...message, status: "stopped" }
                : {
                      ...message,
                      status: "error",
                      error: e instanceof Error ? e.message : String(e)
                  };
        } finally {
            if (active.persistTimer) clearTimeout(active.persistTimer);
            this.#active.delete(conversationId);
            await this.#save(message);
            await conversations.touch(conversationId, {});
            this.live.delete(conversationId);
        }
    }

    /** Shows the change at once. Writes it now, or within PERSIST_INTERVAL_MS. */
    #update(conversationId: string, message: AssistantMessage, now: boolean) {
        this.live.set(conversationId, message);
        const active = this.#active.get(conversationId);
        if (!active) return;
        if (now) {
            if (active.persistTimer) clearTimeout(active.persistTimer);
            active.persistTimer = null;
            this.#save(message);
        } else if (!active.persistTimer) {
            active.persistTimer = setTimeout(() => {
                active.persistTimer = null;
                const latest = this.live.get(conversationId);
                if (latest) this.#save(latest);
            }, PERSIST_INTERVAL_MS);
        }
    }

    async #save(message: ChatMessage): Promise<void> {
        await conversations.db.put("messages", message);
        conversations.notifyMessagesChanged(message.conversationId);
    }
}

/** A timestamp after `previous`, so the message order stays correct in the same millisecond. */
function after(previous: string | undefined): string {
    const now = Date.now();
    const min = previous ? Date.parse(previous) + 1 : now;
    return new Date(Math.max(now, min)).toISOString();
}

export const turns = new TurnService();
