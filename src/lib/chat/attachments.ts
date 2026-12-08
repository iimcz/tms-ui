import { getClientI18n } from "$lib/i18n";
import { goto } from "$app/navigation";
import { resolve } from "$app/paths";
import { CHAT_MOCK } from "$lib/config";
import { conversations } from "./conversations.svelte";
import { newId } from "./ids";
import { loadMessages } from "./messages";
import type { DocumentAttachment, ImageAttachment, ModelInfo } from "./types";

// IndexedDB retains images and originals for local attachments.

/** Longest side of a stored image. Larger images cost more tokens and storage. */
const MAX_IMAGE_SIDE = 1536;
/** Images at or under this size and side length are stored as they are. */
const KEEP_IMAGE_BYTES = 1024 * 1024;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

/** An attachment in the composer, before the message is sent. */
export interface PendingAttachment {
    id: string;
    kind: "image" | "document";
    name: string;
    mimeType: string;
    size: number;
    blobId: string;
    /** Object URL for an image thumbnail. Revoke it when the chip goes away. */
    previewUrl?: string;
    documentId: string | null;
    state: "uploading" | "uploaded" | "failed";
    error?: string;
}

export function isImage(file: File): boolean {
    return IMAGE_TYPES.includes(file.type);
}

/** Returns an error text when the file cannot be attached, otherwise null. */
export function checkFile(file: File, model: ModelInfo | null): string | null {
    if (isImage(file)) {
        return model && !model.supportsImages ? getClientI18n().t("chat.imagesUnsupported") : null;
    }
    if (model && file.size > model.maxDocumentBytes) {
        return getClientI18n().t("chat.fileTooLarge", {
            name: file.name,
            size: Math.round(model.maxDocumentBytes / 1024 / 1024)
        });
    }
    if (model && !matchesTypes(file, model.acceptedDocumentTypes)) {
        return getClientI18n().t("chat.fileTypeUnsupported", { name: file.name });
    }
    return null;
}

function matchesTypes(file: File, accepted: string[]): boolean {
    const name = file.name.toLowerCase();
    return accepted.some((type) =>
        type.startsWith(".") ? name.endsWith(type.toLowerCase()) : file.type === type
    );
}

/** Downscales an image to MAX_IMAGE_SIDE and encodes it as WebP (JPEG where WebP fails). */
export async function prepareImage(file: File): Promise<Blob> {
    const bitmap = await createImageBitmap(file);
    try {
        const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
        if (scale === 1 && file.size <= KEEP_IMAGE_BYTES && file.type !== "image/gif") {
            return file;
        }
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const webp = await toBlob(canvas, "image/webp");
        // Some browsers cannot encode WebP and return PNG instead.
        return webp?.type === "image/webp" ? webp : ((await toBlob(canvas, "image/jpeg")) ?? file);
    } finally {
        bitmap.close();
    }
}

function toBlob(canvas: HTMLCanvasElement, type: string): Promise<Blob | null> {
    return new Promise((resolve) => canvas.toBlob(resolve, type, 0.85));
}

export async function storeBlob(blob: Blob): Promise<string> {
    const blobId = newId();
    await conversations.db.put("blobs", blob, blobId);
    return blobId;
}

export function getBlob(blobId: string): Promise<Blob | undefined> {
    return conversations.db.get("blobs", blobId);
}

export function deleteBlob(blobId: string): Promise<void> {
    return conversations.db.delete("blobs", blobId);
}

export function blobToDataUrl(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
    });
}

/** Opens a stored file: images and PDF in a new tab, other files as a download. */
export async function openBlob(blobId: string, name: string): Promise<void> {
    const blob = await getBlob(blobId);
    if (!blob) throw new Error(getClientI18n().t("chat.fileMissing", { name }));
    const url = URL.createObjectURL(blob);
    if (blob.type.startsWith("image/") || blob.type === "application/pdf") {
        window.open(url, "_blank", "noopener");
    } else {
        const link = document.createElement("a");
        link.href = url;
        link.download = name;
        link.click();
    }
    // The new tab or the download has the data by then.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function openAttachment(attachment: {
    documentId: string | null;
    blobId: string;
    name: string;
}) {
    return attachment.documentId && !CHAT_MOCK
        ? goto(resolve(`/chat/documents/${encodeURIComponent(attachment.documentId)}`))
        : openBlob(attachment.blobId, attachment.name);
}

/** Finds a local attachment for a simulated or legacy citation. */
export async function findDocument(
    conversationId: string,
    documentId: string
): Promise<DocumentAttachment | undefined> {
    const pinned = conversations
        .get(conversationId)
        ?.pinnedDocuments.find((document) => (document.documentId ?? document.id) === documentId);
    if (pinned) return pinned;
    for (const message of await loadMessages(conversations.db, conversationId)) {
        if (message.role !== "user") continue;
        const found = message.documents.find(
            (document) => (document.documentId ?? document.id) === documentId
        );
        if (found) return found;
    }
    return undefined;
}

export function toStoredImage(pending: PendingAttachment): ImageAttachment {
    return {
        id: pending.id,
        kind: "image",
        name: pending.name,
        mimeType: pending.mimeType,
        blobId: pending.blobId
    };
}

export function toStoredDocument(pending: PendingAttachment): DocumentAttachment {
    return {
        id: pending.id,
        kind: "document",
        name: pending.name,
        mimeType: pending.mimeType,
        size: pending.size,
        blobId: pending.blobId,
        documentId: pending.documentId
    };
}
