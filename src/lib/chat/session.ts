import { chatApi } from "./api";
import { conversations } from "./conversations.svelte";

/** Creations in progress, by conversation id, so two callers do not create two sessions. */
const pending = new Map<string, Promise<string>>();

/**
 * Returns the server chat session of a conversation, and creates it if it has none.
 * Pre-processing of the resources starts on the server at this point (CHAT_PLAN.md §2.4).
 * Throws when the server cannot create the session.
 */
export function ensureSession(conversationId: string): Promise<string> {
    const conversation = conversations.get(conversationId);
    if (!conversation) return Promise.reject(new Error("The conversation does not exist."));
    if (conversation.sessionId) return Promise.resolve(conversation.sessionId);

    let creation = pending.get(conversationId);
    if (!creation) {
        creation = chatApi
            .createSession([...conversation.resources, ...conversation.pinnedResources])
            .then(async ({ sessionId }) => {
                await conversations.setSessionId(conversationId, sessionId);
                return sessionId;
            })
            .finally(() => pending.delete(conversationId));
        pending.set(conversationId, creation);
    }
    return creation;
}
