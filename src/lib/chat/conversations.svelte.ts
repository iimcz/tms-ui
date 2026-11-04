import { chatApi } from "./api";
import { deleteConversation, openChatDb, type ChatDb } from "./db";
import { newId } from "./ids";
import {
    resourceKey,
    type AutonomyLevel,
    type Conversation,
    type DocumentAttachment,
    type ResourceRef,
    type Usage
} from "./types";

export const TITLE_MAX_LENGTH = 100;

/** Posted on the BroadcastChannel after each write, so other tabs read the change. */
type SyncEvent =
    { type: "conversation"; id: string } | { type: "messages"; conversationId: string };

type MessagesListener = (conversationId: string) => void;

export interface NewConversation {
    title: string;
    autonomyLevel: AutonomyLevel;
    resources: ResourceRef[];
}

/**
 * The conversation list of the signed-in user. Persists to IndexedDB and keeps other tabs
 * of the same user in sync (CHAT_PLAN.md §2.15).
 */
class ConversationStore {
    // Raw state: records go to IndexedDB, which cannot clone Svelte proxies. Replace a
    // record to change it; do not mutate it.
    list = $state.raw<Conversation[]>([]);
    ready = $state(false);
    error = $state("");

    /** Most recent activity first. */
    readonly sorted = $derived(
        [...this.list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    );

    #userId: string | null = null;
    #db: ChatDb | null = null;
    #channel: BroadcastChannel | null = null;
    #messagesListeners: MessagesListener[] = [];

    /** The open database. Throws when no user is signed in. */
    get db(): ChatDb {
        return this.#requireDb();
    }

    /** Opens the database of the user. Call it again after a user change. */
    async open(userId: string): Promise<void> {
        if (this.#userId === userId) return;
        this.close();
        this.#userId = userId;
        try {
            const db = await openChatDb(userId);
            if (this.#userId !== userId) {
                db.close();
                return;
            }
            this.#db = db;
            this.#channel = new BroadcastChannel(`tms.chat.${userId}`);
            this.#channel.onmessage = (event: MessageEvent<SyncEvent>) => this.#onSync(event.data);
            this.list = await db.getAll("conversations");
            this.ready = true;
            // Asks the browser not to evict the history under storage pressure.
            navigator.storage?.persist?.().catch(() => {});
        } catch (e) {
            this.error = `Cannot open the chat history: ${e instanceof Error ? e.message : String(e)}`;
        }
    }

    close(): void {
        this.#channel?.close();
        this.#db?.close();
        this.#channel = null;
        this.#db = null;
        this.#userId = null;
        this.list = [];
        this.ready = false;
        this.error = "";
    }

    get(id: string): Conversation | undefined {
        return this.list.find((conversation) => conversation.id === id);
    }

    async create(input: NewConversation): Promise<Conversation> {
        const now = new Date().toISOString();
        const conversation: Conversation = {
            id: newId(),
            title: input.title.trim().slice(0, TITLE_MAX_LENGTH),
            sessionId: null,
            autonomyLevel: input.autonomyLevel,
            // The caller can pass $state arrays; IndexedDB needs plain data.
            resources: $state.snapshot(input.resources),
            pinnedResources: [],
            pinnedDocuments: [],
            createdAt: now,
            updatedAt: now,
            lastUsage: null
        };
        await this.#put(conversation);
        return conversation;
    }

    async rename(id: string, title: string): Promise<void> {
        const conversation = this.get(id);
        const trimmed = title.trim().slice(0, TITLE_MAX_LENGTH);
        if (!conversation || !trimmed || trimmed === conversation.title) return;
        // A rename is not activity, so updatedAt stays and the list order does not change.
        await this.#put({ ...conversation, title: trimmed });
    }

    async setSessionId(id: string, sessionId: string | null): Promise<void> {
        const conversation = this.get(id);
        if (!conversation || conversation.sessionId === sessionId) return;
        await this.#put({ ...conversation, sessionId });
    }

    /** Stores a new session after a recovery, with the new ids of the pinned documents (§2.5). */
    async replaceSession(
        id: string,
        sessionId: string,
        pinnedDocuments: DocumentAttachment[]
    ): Promise<void> {
        const conversation = this.get(id);
        if (!conversation) return;
        await this.#put({ ...conversation, sessionId, pinnedDocuments });
    }

    /** The level applies from the next turn (CHAT_PLAN.md §2.10). */
    async setAutonomyLevel(id: string, autonomyLevel: AutonomyLevel): Promise<void> {
        const conversation = this.get(id);
        if (!conversation || conversation.autonomyLevel === autonomyLevel) return;
        await this.#put({ ...conversation, autonomyLevel });
    }

    /** Pins resources and documents to the conversation scope (§2.8). Skips duplicates. */
    async pin(
        id: string,
        resources: ResourceRef[],
        documents: DocumentAttachment[]
    ): Promise<void> {
        const conversation = this.get(id);
        if (!conversation || (resources.length === 0 && documents.length === 0)) return;
        const known = new Set(
            [...conversation.resources, ...conversation.pinnedResources].map(resourceKey)
        );
        await this.#put({
            ...conversation,
            pinnedResources: [
                ...conversation.pinnedResources,
                ...$state.snapshot(resources).filter((ref) => !known.has(resourceKey(ref)))
            ],
            pinnedDocuments: [...conversation.pinnedDocuments, ...$state.snapshot(documents)]
        });
    }

    async unpinResource(id: string, key: string): Promise<void> {
        const conversation = this.get(id);
        if (!conversation) return;
        await this.#put({
            ...conversation,
            pinnedResources: conversation.pinnedResources.filter((ref) => resourceKey(ref) !== key)
        });
    }

    /** Removes a pinned document. Its file goes too: no message refers to it (§2.8). */
    async unpinDocument(id: string, attachmentId: string): Promise<void> {
        const conversation = this.get(id);
        const document = conversation?.pinnedDocuments.find((item) => item.id === attachmentId);
        if (!conversation || !document) return;
        await this.#put({
            ...conversation,
            pinnedDocuments: conversation.pinnedDocuments.filter((item) => item.id !== attachmentId)
        });
        await this.#requireDb().delete("blobs", document.blobId);
    }

    /** Records activity: a new message, or new token usage. */
    async touch(id: string, patch: { lastUsage?: Usage }): Promise<void> {
        const conversation = this.get(id);
        if (!conversation) return;
        await this.#put({ ...conversation, ...patch, updatedAt: new Date().toISOString() });
    }

    /**
     * Calls `listener` when the messages of a conversation change, in this tab or in another
     * tab. Returns a function that removes the listener.
     */
    onMessagesChanged(listener: MessagesListener): () => void {
        this.#messagesListeners.push(listener);
        return () => {
            this.#messagesListeners = this.#messagesListeners.filter((item) => item !== listener);
        };
    }

    /** Call after each message write. */
    notifyMessagesChanged(conversationId: string): void {
        this.#post({ type: "messages", conversationId });
        this.#messagesListeners.forEach((listener) => listener(conversationId));
    }

    async remove(id: string): Promise<void> {
        const sessionId = this.get(id)?.sessionId;
        await deleteConversation(this.#requireDb(), id);
        this.list = this.list.filter((conversation) => conversation.id !== id);
        this.#post({ type: "conversation", id });
        // The server frees the pre-processed data. The server also deletes idle sessions,
        // so a failure here is not an error for the user.
        if (sessionId) chatApi.deleteSession(sessionId).catch(() => {});
    }

    async #put(conversation: Conversation): Promise<void> {
        await this.#requireDb().put("conversations", conversation);
        this.#upsert(conversation);
        this.#post({ type: "conversation", id: conversation.id });
    }

    #upsert(conversation: Conversation): void {
        this.list = this.get(conversation.id)
            ? this.list.map((item) => (item.id === conversation.id ? conversation : item))
            : [...this.list, conversation];
    }

    async #onSync(event: SyncEvent): Promise<void> {
        if (event.type === "messages") {
            this.#messagesListeners.forEach((listener) => listener(event.conversationId));
            return;
        }
        if (!this.#db) return;
        const conversation = await this.#db.get("conversations", event.id);
        if (conversation) {
            this.#upsert(conversation);
        } else {
            this.list = this.list.filter((item) => item.id !== event.id);
        }
    }

    #post(event: SyncEvent): void {
        this.#channel?.postMessage(event);
    }

    #requireDb(): ChatDb {
        if (!this.#db) throw new Error("The chat history is not open.");
        return this.#db;
    }
}

export const conversations = new ConversationStore();
