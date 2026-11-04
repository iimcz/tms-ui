import { SvelteSet } from "svelte/reactivity";
import { ApiError } from "$lib/api";
import { chatApi } from "./api";
import { conversations } from "./conversations.svelte";
import { loadMessages } from "./messages";
import { resourceKey, type DocumentAttachment, type ResourceRef } from "./types";

/** Creations and recoveries in progress, by conversation id, so they run only once. */
const pending = new Map<string, Promise<string>>();

/** Conversations whose session the client creates again (§2.5). The UI shows a notice. */
export const recovering = new SvelteSet<string>();

export function isSessionNotFound(e: unknown): boolean {
    return e instanceof ApiError && e.status === 404 && e.code === "session_not_found";
}

/**
 * Returns the server chat session of a conversation, and creates it if it has none.
 * Pre-processing of the resources starts on the server at this point (CHAT_PLAN.md §2.4).
 * Throws when the server cannot create the session.
 */
export function ensureSession(conversationId: string): Promise<string> {
    const conversation = conversations.get(conversationId);
    if (!conversation) return Promise.reject(new Error("The conversation does not exist."));
    if (conversation.sessionId) return Promise.resolve(conversation.sessionId);
    return once(conversationId, async () => {
        const { sessionId } = await chatApi.createSession([
            ...conversation.resources,
            ...conversation.pinnedResources
        ]);
        await conversations.setSessionId(conversationId, sessionId);
        return sessionId;
    });
}

/**
 * Runs `action` with the session of the conversation. When the server lost the session,
 * creates it again (§2.5) and runs `action` once more.
 */
export async function withSession<T>(
    conversationId: string,
    action: (sessionId: string) => Promise<T>
): Promise<T> {
    const sessionId = await ensureSession(conversationId);
    try {
        return await action(sessionId);
    } catch (e) {
        if (!isSessionNotFound(e)) throw e;
        return action(await recoverSession(conversationId, sessionId));
    }
}

/**
 * Creates the session again after the server lost it (CHAT_PLAN.md §2.5):
 *
 * 1. Create a session with all resources of the conversation: base, pinned, and the
 *    resources of each message.
 * 2. Upload all documents again from IndexedDB. The server gives them new ids.
 * 3. Store the new document ids and the new session id.
 *
 * `lostSessionId` is the session that failed. If the conversation has a different session
 * already, another caller recovered it, and that session is returned.
 */
export function recoverSession(conversationId: string, lostSessionId: string): Promise<string> {
    const current = conversations.get(conversationId)?.sessionId;
    if (current && current !== lostSessionId) return Promise.resolve(current);
    return once(conversationId, async () => {
        recovering.add(conversationId);
        try {
            return await recreate(conversationId);
        } finally {
            recovering.delete(conversationId);
        }
    });
}

async function recreate(conversationId: string): Promise<string> {
    const conversation = conversations.get(conversationId);
    if (!conversation) throw new Error("The conversation does not exist.");
    const messages = await loadMessages(conversations.db, conversationId);

    const resources = new Map<string, ResourceRef>();
    for (const ref of [
        ...conversation.resources,
        ...conversation.pinnedResources,
        ...messages.flatMap((message) => (message.role === "user" ? message.resources : []))
    ]) {
        resources.set(resourceKey(ref), ref);
    }
    const { sessionId } = await chatApi.createSession([...resources.values()]);

    // Old document id → new document id. A file that is not stored any more gets no id.
    const ids = new Map<string, string>();
    const documents = [
        ...conversation.pinnedDocuments,
        ...messages.flatMap((message) => (message.role === "user" ? message.documents : []))
    ];
    for (const document of documents) {
        if (!document.documentId || ids.has(document.documentId)) continue;
        const blob = await conversations.db.get("blobs", document.blobId);
        if (!blob) continue;
        const { documentId } = await chatApi.uploadDocument(sessionId, blob, document.name);
        ids.set(document.documentId, documentId);
    }

    const remap = (document: DocumentAttachment): DocumentAttachment => ({
        ...document,
        documentId: document.documentId ? (ids.get(document.documentId) ?? null) : null
    });
    for (const message of messages) {
        if (message.role !== "user" || message.documents.length === 0) continue;
        await conversations.db.put("messages", {
            ...message,
            documents: message.documents.map(remap)
        });
    }
    await conversations.replaceSession(
        conversationId,
        sessionId,
        conversation.pinnedDocuments.map(remap)
    );
    conversations.notifyMessagesChanged(conversationId);
    return sessionId;
}

function once(conversationId: string, run: () => Promise<string>): Promise<string> {
    let promise = pending.get(conversationId);
    if (!promise) {
        promise = run().finally(() => pending.delete(conversationId));
        pending.set(conversationId, promise);
    }
    return promise;
}
