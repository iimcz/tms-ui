import { getClientI18n } from "$lib/i18n";
import { SvelteMap, SvelteSet } from "svelte/reactivity";
import { ApiError } from "$lib/api";
import { chatApi } from "./api";
import { conversations } from "./conversations.svelte";
import { newId } from "./ids";
import { applyEvent, historyForModel, loadMessages } from "./messages";
import { notifyTurnFinished, scheduleNotificationPermission } from "./notifications";
import { isSessionNotFound, recoverSession, withSession } from "./session";
import { blobToDataUrl, getBlob } from "./attachments";
import type {
    AssistantMessage,
    ChatMessage,
    DocumentAttachment,
    ImageAttachment,
    ResourceRef,
    TurnRequest,
    UserMessage
} from "./types";

/** What the composer sends (CHAT_PLAN.md §2.8). */
export interface SendInput {
    text: string;
    images: ImageAttachment[];
    /** Message scope: go with this message only. */
    documents: DocumentAttachment[];
    resources: ResourceRef[];
    /** Conversation scope: go with all later turns. */
    pinnedResources: ResourceRef[];
}

/** IndexedDB write interval for a running turn. Each text delta would be too many writes. */
const PERSIST_INTERVAL_MS = 500;
/** Reconnect delays (CHAT_PLAN.md §2.12). The last value repeats. */
const RECONNECT_DELAYS_MS = [1000, 2000, 5000, 10000];

interface ActiveTurn {
    controller: AbortController;
    persistTimer: ReturnType<typeof setTimeout> | null;
}

function isLive(message: ChatMessage | undefined): message is AssistantMessage {
    return (
        message?.role === "assistant" &&
        (message.status === "queued" || message.status === "running")
    );
}

/**
 * Runs assistant turns. A turn is a server job (CHAT_PLAN.md §2.12): this service starts it,
 * follows its events, reconnects after a drop, and resumes it after a reload.
 *
 * Only one tab follows a turn: the tab that holds the Web Lock of the message. Other tabs
 * wait for the lock and read the progress from IndexedDB. When the following tab closes,
 * the next tab gets the lock and continues from the last stored event.
 */
class TurnService {
    /** The live assistant message of each turn that this tab follows, by conversation id. */
    readonly live = new SvelteMap<string, AssistantMessage>();
    /** Conversations with a running turn in any tab. */
    readonly running = new SvelteSet<string>();
    /** Conversations whose connection dropped; a reconnect is waiting. */
    readonly reconnecting = new SvelteSet<string>();

    readonly #active = new Map<string, ActiveTurn>();
    /** Assistant message ids that this tab follows or waits to follow. */
    readonly #followed = new Set<string>();
    #unsubscribe: (() => void) | null = null;
    /** Set on logout: stop following, but keep the turns live for the next sign-in. */
    #detached = false;

    isRunning(conversationId: string): boolean {
        return this.running.has(conversationId);
    }

    /**
     * Resumes the unfinished turns of the user. Call after the conversation store opens.
     * Also follows turns that other tabs start later.
     */
    async resume(): Promise<void> {
        this.#detached = false;
        this.#unsubscribe?.();
        this.#unsubscribe = conversations.onMessagesChanged((id) => this.#check(id));
        const messages = await conversations.db.getAll("messages");
        for (const message of messages) {
            if (isLive(message)) this.#follow(message.conversationId, message.id);
        }
    }

    /**
     * Stops following all turns without a cancel. Call before the conversation store closes.
     * The server jobs continue, and `resume()` follows them again after the next sign-in.
     */
    detach(): void {
        this.#detached = true;
        this.#unsubscribe?.();
        this.#unsubscribe = null;
        this.#active.forEach((active) => active.controller.abort());
        this.live.clear();
        this.running.clear();
        this.reconnecting.clear();
    }

    async send(conversationId: string, input: SendInput): Promise<void> {
        if (this.isRunning(conversationId)) return;
        await conversations.pin(conversationId, input.pinnedResources);
        const message: UserMessage = {
            id: newId(),
            conversationId,
            role: "user",
            text: input.text,
            images: input.images,
            documents: input.documents,
            resources: input.resources,
            createdAt: new Date().toISOString()
        };
        await this.#save(message);
        await conversations.touch(conversationId, {});
        await this.#start(conversationId);
    }

    /** Replaces an assistant message with a new answer. Also used to retry a failed turn. */
    async regenerate(message: AssistantMessage): Promise<void> {
        if (this.isRunning(message.conversationId)) return;
        await conversations.db.delete("messages", message.id);
        conversations.notifyMessagesChanged(message.conversationId);
        await this.#start(message.conversationId);
    }

    /** Stops the running turn of a conversation, also when another tab follows it. */
    async stop(conversationId: string): Promise<void> {
        const message =
            this.live.get(conversationId) ??
            (await loadMessages(conversations.db, conversationId)).filter(isLive).at(-1);
        if (!message) return;
        const tx = conversations.db.transaction("messages", "readwrite");
        const stored = await tx.store.get(message.id);
        if (isLive(stored) && stored.submission && !stored.turnId)
            await tx.store.put({ ...stored, cancelRequested: true });
        await tx.done;

        const sessionId = conversations.get(conversationId)?.sessionId;
        if (isLive(stored) && stored.turnId && sessionId)
            await chatApi.cancelTurn(sessionId, stored.turnId);
    }

    async #start(conversationId: string): Promise<void> {
        const conversation = conversations.get(conversationId);
        if (!conversation) return;
        const history = historyForModel(await loadMessages(conversations.db, conversationId));

        const submission: TurnRequest = {
            autonomyLevel: conversation.autonomyLevel,
            resources: [...conversation.resources, ...conversation.pinnedResources],
            documentIds: conversation.pinnedDocuments.flatMap((document) =>
                document.documentId ? [document.documentId] : []
            ),
            messages: await withImageData(history)
        };
        const message: AssistantMessage = {
            id: newId(),
            conversationId,
            role: "assistant",
            steps: [],
            sources: [],
            turnId: null,
            lastEventSeq: 0,
            autonomyLevel: conversation.autonomyLevel,
            status: "queued",
            submission,
            createdAt: after(history.at(-1)?.createdAt)
        };
        this.running.add(conversationId);
        this.live.set(conversationId, message);
        await this.#save(message);

        await this.#follow(conversationId, message.id);
    }

    /** Called when the messages of a conversation change, in this tab or another tab. */
    async #check(conversationId: string): Promise<void> {
        if (!conversations.get(conversationId)) {
            this.#active.get(conversationId)?.controller.abort();
            this.running.delete(conversationId);
            return;
        }
        const live = (await loadMessages(conversations.db, conversationId)).filter(isLive);
        if (live.length === 0 && !this.live.has(conversationId)) {
            this.running.delete(conversationId);
        }
        for (const message of live) this.#follow(conversationId, message.id);
    }

    /** Follows a turn while this tab holds its lock. Waits for the lock if another tab has it. */
    async #follow(conversationId: string, messageId: string): Promise<void> {
        if (this.#followed.has(messageId)) return;
        this.#followed.add(messageId);
        this.running.add(conversationId);
        try {
            // Web Locks exist only in secure contexts. Without them each tab follows; the
            // writes are idempotent by event number (§2.15).
            if (navigator.locks) {
                await navigator.locks.request(`tms.chat.turn.${messageId}`, () =>
                    this.#followLocked(conversationId, messageId)
                );
            } else {
                await this.#followLocked(conversationId, messageId);
            }
        } finally {
            this.#followed.delete(messageId);
            if (!this.#detached) await this.#check(conversationId);
        }
    }

    async #followLocked(conversationId: string, messageId: string): Promise<void> {
        // Read again: the turn can have ended while this tab waited for the lock.
        let message = await conversations.db.get("messages", messageId);
        if (!isLive(message) || this.#active.has(conversationId)) return;

        let sessionId = conversations.get(conversationId)?.sessionId;
        let turnId = message.turnId;
        const active: ActiveTurn = { controller: new AbortController(), persistTimer: null };
        const signal = active.controller.signal;
        this.#active.set(conversationId, active);
        this.live.set(conversationId, message);
        scheduleNotificationPermission(message.createdAt, signal);

        let attempt = 0;
        try {
            if (!turnId) {
                const submission = message.submission;
                if (!submission) {
                    message = {
                        ...message,
                        status: "error",
                        error: getClientI18n().t("chat.answerNotStarted")
                    };
                } else {
                    const submitted = await this.#submit(
                        conversationId,
                        messageId,
                        submission,
                        signal
                    );
                    sessionId = submitted.sessionId;
                    turnId = submitted.turnId;
                    message = {
                        ...message,
                        turnId,
                        submission: undefined
                    };
                    await this.#save(message);
                    this.live.set(conversationId, message);
                }
            }
            if (sessionId && turnId) {
                const latest = await conversations.db.get("messages", messageId);
                if (latest?.role === "assistant" && latest.cancelRequested)
                    await chatApi.cancelTurn(sessionId, turnId);
            }
            if (turnId && !sessionId) {
                message = {
                    ...message,
                    status: "lost",
                    error: getClientI18n().t("chat.answerLost")
                };
            }
            while (sessionId && turnId && isLive(message) && !signal.aborted) {
                try {
                    for await (const event of chatApi.turnEvents(
                        sessionId,
                        turnId,
                        message.lastEventSeq,
                        signal
                    )) {
                        attempt = 0;
                        this.reconnecting.delete(conversationId);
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
                        this.#update(conversationId, message);
                        if (!isLive(message)) break;
                    }
                } catch (e) {
                    if (signal.aborted) break;
                    if (e instanceof ApiError && e.status === 404) {
                        message = {
                            ...message,
                            status: "lost",
                            error: getClientI18n().t("chat.answerLost")
                        };
                        break;
                    }
                    console.warn("The turn connection failed.", e);
                }
                if (!isLive(message) || signal.aborted) break;

                // The stream closed before the turn ended: reconnect after a delay.
                this.reconnecting.add(conversationId);
                const delay =
                    RECONNECT_DELAYS_MS[Math.min(attempt, RECONNECT_DELAYS_MS.length - 1)];
                attempt++;
                await sleep(delay, signal);
            }
            if (signal.aborted && isLive(message) && !this.#detached) {
                message = { ...message, status: "stopped" };
            }
        } catch (e) {
            if (!this.#detached) message = { ...message, status: "error", error: errorText(e) };
        } finally {
            if (active.persistTimer) clearTimeout(active.persistTimer);
            this.#active.delete(conversationId);
            this.reconnecting.delete(conversationId);
        }
        if (this.#detached) return;
        try {
            await this.#save(message);
            await conversations.touch(conversationId, {});
        } finally {
            this.live.delete(conversationId);
        }
        notifyTurnFinished(message);
    }

    async #submit(conversationId: string, key: string, request: TurnRequest, signal: AbortSignal) {
        let attempt = 0;
        while (!signal.aborted) {
            try {
                const started = await withSession(conversationId, async (sessionId) => {
                    try {
                        return {
                            sessionId,
                            ...(await chatApi.startTurn(sessionId, key, request, signal))
                        };
                    } catch (e) {
                        if (!(e instanceof ApiError) || e.code !== "session_turn_capacity") throw e;
                        await chatApi.deleteSession(sessionId).catch((cause) => {
                            if (!isSessionNotFound(cause)) throw cause;
                        });
                        const replacement = await recoverSession(conversationId, sessionId);
                        return {
                            sessionId: replacement,
                            ...(await chatApi.startTurn(replacement, key, request, signal))
                        };
                    }
                });
                this.reconnecting.delete(conversationId);
                return started;
            } catch (e) {
                const retry = e instanceof TypeError || (e instanceof ApiError && e.status >= 500);
                if (!retry || signal.aborted) throw e;
                this.reconnecting.add(conversationId);
                await sleep(
                    RECONNECT_DELAYS_MS[Math.min(attempt++, RECONNECT_DELAYS_MS.length - 1)],
                    signal
                );
            }
        }
        throw signal.reason;
    }

    /** Shows the change at once. Writes it within PERSIST_INTERVAL_MS. */
    #update(conversationId: string, message: AssistantMessage) {
        this.live.set(conversationId, message);
        const active = this.#active.get(conversationId);
        if (!active || active.persistTimer) return;
        active.persistTimer = setTimeout(() => {
            active.persistTimer = null;
            const latest = this.live.get(conversationId);
            if (latest) this.#save(latest);
        }, PERSIST_INTERVAL_MS);
    }

    /**
     * Writes a message. An assistant message is not written over a copy with more events:
     * without Web Locks, two tabs can follow the same turn (§2.15).
     */
    async #save(message: ChatMessage): Promise<void> {
        const tx = conversations.db.transaction(["conversations", "messages"], "readwrite");
        const store = tx.objectStore("messages");
        const conversation = await tx.objectStore("conversations").get(message.conversationId);
        const stored = await store.get(message.id);
        const older =
            stored?.role === "assistant" &&
            message.role === "assistant" &&
            stored.lastEventSeq > message.lastEventSeq;
        if (conversation && !older) {
            const cancellationPending = stored?.role === "assistant" && stored.cancelRequested;
            await store.put(
                message.role === "assistant" && cancellationPending
                    ? { ...message, cancelRequested: true }
                    : message
            );
        }
        await tx.done;
        conversations.notifyMessagesChanged(message.conversationId);
    }
}

/**
 * Adds the image data to the user messages of a request. The server is stateless for the
 * history (CHAT_PLAN.md §2.3), so each turn sends the images again.
 */
async function withImageData(messages: ChatMessage[]): Promise<ChatMessage[]> {
    return Promise.all(
        messages.map(async (message) => {
            if (message.role !== "user" || message.images.length === 0) return message;
            const images = await Promise.all(
                message.images.map(async (image) => {
                    const blob = await getBlob(image.blobId);
                    return blob ? { ...image, dataUrl: await blobToDataUrl(blob) } : image;
                })
            );
            return { ...message, images };
        })
    );
}

/** A timestamp after `previous`, so the message order stays correct in the same millisecond. */
function after(previous: string | undefined): string {
    const now = Date.now();
    const min = previous ? Date.parse(previous) + 1 : now;
    return new Date(Math.max(now, min)).toISOString();
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
        if (signal.aborted) return resolve();
        const timer = setTimeout(finish, ms);
        signal.addEventListener("abort", finish, { once: true });
        function finish() {
            clearTimeout(timer);
            signal.removeEventListener("abort", finish);
            resolve();
        }
    });
}

function errorText(e: unknown): string {
    return e instanceof Error ? e.message : String(e);
}

export const turns = new TurnService();
