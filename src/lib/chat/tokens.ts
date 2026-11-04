import type { ChatMessage, Conversation } from "./types";
import { assistantText } from "./types";

// Token estimates for the context meter (CHAT_PLAN.md §2.6). The server reports the real
// numbers after each turn; these estimates only fill the gaps before that.

/** Rough rule for English and Czech text with common tokenizers. */
const CHARS_PER_TOKEN = 4;
/** A downscaled image (longest side 1536 px) costs about this much with common vision models. */
export const TOKENS_PER_IMAGE = 800;
/** System prompt and tool definitions. A guess until the server reports usage. */
const BASE_TOKENS = 1200;

export const WARNING_RATIO = 0.7;
export const ERROR_RATIO = 0.9;

export type ContextLevel = "ok" | "warning" | "error" | "full";

export function estimateTokens(text: string): number {
    return Math.ceil(text.length / CHARS_PER_TOKEN);
}

/**
 * Tokens that the conversation uses now. The last reported usage is exact for the history
 * up to that turn. Without a report, estimate from the stored text.
 */
export function usedTokens(
    conversation: Conversation,
    messages: ChatMessage[]
): {
    tokens: number;
    exact: boolean;
} {
    const usage = conversation.lastUsage;
    if (usage) return { tokens: usage.promptTokens + usage.completionTokens, exact: true };
    const text = messages
        .map((message) => (message.role === "user" ? message.text : assistantText(message)))
        .join("\n");
    const images = messages.reduce(
        (count, message) => count + (message.role === "user" ? message.images.length : 0),
        0
    );
    return {
        tokens:
            messages.length === 0
                ? 0
                : BASE_TOKENS + estimateTokens(text) + images * TOKENS_PER_IMAGE,
        exact: false
    };
}

export function contextLevel(tokens: number, contextWindow: number): ContextLevel {
    const ratio = tokens / contextWindow;
    if (ratio > 1) return "full";
    if (ratio >= ERROR_RATIO) return "error";
    if (ratio >= WARNING_RATIO) return "warning";
    return "ok";
}
