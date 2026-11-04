import type { ChatDb } from "./db";
import type { AssistantMessage, ChatEvent, ChatMessage } from "./types";

/** The messages of a conversation, oldest first. */
export async function loadMessages(db: ChatDb, conversationId: string): Promise<ChatMessage[]> {
    const messages = await db.getAllFromIndex("messages", "byConversation", conversationId);
    return messages.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Returns a new message with the event applied. The input message does not change. */
export function applyEvent(message: AssistantMessage, event: ChatEvent): AssistantMessage {
    switch (event.type) {
        case "turn":
            return { ...message, turnId: event.turnId, status: event.state };
        case "text": {
            const steps = [...message.steps];
            const last = steps.at(-1);
            if (last?.type === "text")
                steps[steps.length - 1] = { ...last, text: last.text + event.delta };
            else steps.push({ type: "text", text: event.delta });
            return { ...message, steps, status: "running" };
        }
        case "source": {
            const sources = message.sources.filter((item) => item.id !== event.source.id);
            return { ...message, sources: [...sources, event.source] };
        }
        case "tool_call":
            return {
                ...message,
                status: "running",
                steps: [
                    ...message.steps,
                    {
                        type: "tool",
                        id: event.id,
                        name: event.name,
                        arguments: event.arguments,
                        startedAt: new Date().toISOString()
                    }
                ]
            };
        case "tool_progress":
        case "tool_result":
            return {
                ...message,
                steps: message.steps.map((step) => {
                    if (step.type !== "tool" || step.id !== event.id) return step;
                    return event.type === "tool_progress"
                        ? { ...step, progress: { message: event.message, percent: event.percent } }
                        : {
                              ...step,
                              result: event.content,
                              isError: event.isError,
                              progress: undefined,
                              endedAt: new Date().toISOString()
                          };
                })
            };
        case "error":
            return { ...message, status: "error", error: event.message };
        case "done":
            return { ...message, status: "done" };
        case "cancelled":
            return { ...message, status: "stopped" };
        case "usage":
            return message;
    }
}

/** Messages that go back to the model as history. Failed turns add nothing useful. */
export function historyForModel(messages: ChatMessage[]): ChatMessage[] {
    return messages.filter(
        (message) =>
            message.role === "user" || message.status === "done" || message.status === "stopped"
    );
}
