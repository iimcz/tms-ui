import { getClientI18n } from "$lib/i18n";
import { SvelteSet } from "svelte/reactivity";
import { ApiError } from "$lib/api";
import { chatApi } from "./api";
import { conversations } from "./conversations.svelte";
import { loadMessages } from "./messages";
import { resourceKey, type ResourceRef } from "./types";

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
    if (!conversation)
        return Promise.reject(new Error(getClientI18n().t("chat.sessionConversationMissing")));
    if (conversation.sessionId) return Promise.resolve(conversation.sessionId);
    return once(conversationId, async () => {
        const { sessionId } = await chatApi.createSession(conversationId, [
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
 * 2. Keep the existing document IDs, which belong to the shared corpus.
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
    if (!conversation) throw new Error(getClientI18n().t("chat.sessionConversationMissing"));
    const messages = await loadMessages(conversations.db, conversationId);

    const resources = new Map<string, ResourceRef>();
    for (const ref of [
        ...conversation.resources,
        ...conversation.pinnedResources,
        ...messages.flatMap((message) => (message.role === "user" ? message.resources : []))
    ]) {
        resources.set(resourceKey(ref), ref);
    }
    const { sessionId } = await chatApi.createSession(conversationId, [...resources.values()]);
    await conversations.setSessionId(conversationId, sessionId);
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
