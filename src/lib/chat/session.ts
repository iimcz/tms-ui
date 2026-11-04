import { chatApi } from "./api";
import { conversations } from "./conversations.svelte";
import type { Conversation } from "./types";

/**
 * Creates the server chat session of a conversation, if it has none. Pre-processing of the
 * resources starts on the server at this point (CHAT_PLAN.md §2.4).
 *
 * A failure leaves `sessionId` null. The first turn tries again (§2.5), so the caller does
 * not need to show the error.
 */
export async function ensureSession(conversation: Conversation): Promise<void> {
    if (conversation.sessionId) return;
    try {
        const { sessionId } = await chatApi.createSession([
            ...conversation.resources,
            ...conversation.pinnedResources
        ]);
        await conversations.setSessionId(conversation.id, sessionId);
    } catch (e) {
        console.warn("Cannot create the chat session.", e);
    }
}
