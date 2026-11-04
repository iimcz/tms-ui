import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { ChatMessage, Conversation } from "./types";

interface ChatSchema extends DBSchema {
    conversations: {
        key: string;
        value: Conversation;
    };
    messages: {
        key: string;
        value: ChatMessage;
        indexes: { byConversation: string };
    };
    /** Image and document files. The key is the `blobId` of the attachment. */
    blobs: {
        key: string;
        value: Blob;
    };
}

export type ChatDb = IDBPDatabase<ChatSchema>;

const VERSION = 1;

/** Opens the chat database of one user. Each user has a separate database (CHAT_PLAN.md §2.3). */
export function openChatDb(userId: string): Promise<ChatDb> {
    return openDB<ChatSchema>(`tms.chat.${userId}`, VERSION, {
        upgrade(db) {
            db.createObjectStore("conversations", { keyPath: "id" });
            db.createObjectStore("messages", { keyPath: "id" }).createIndex(
                "byConversation",
                "conversationId"
            );
            db.createObjectStore("blobs");
        }
    });
}

/** Deletes a conversation with all its messages and files in one transaction. */
export async function deleteConversation(db: ChatDb, id: string): Promise<void> {
    const tx = db.transaction(["conversations", "messages", "blobs"], "readwrite");
    const conversations = tx.objectStore("conversations");
    const messages = tx.objectStore("messages");
    const blobs = tx.objectStore("blobs");

    const blobIds = new Set<string>();
    const conversation = await conversations.get(id);
    conversation?.pinnedDocuments.forEach((document) => blobIds.add(document.blobId));

    let cursor = await messages.index("byConversation").openCursor(id);
    while (cursor) {
        const message = cursor.value;
        if (message.role === "user") {
            message.images.forEach((image) => blobIds.add(image.blobId));
            message.documents.forEach((document) => blobIds.add(document.blobId));
        }
        await cursor.delete();
        cursor = await cursor.continue();
    }

    await Promise.all([...blobIds].map((blobId) => blobs.delete(blobId)));
    await conversations.delete(id);
    await tx.done;
}
