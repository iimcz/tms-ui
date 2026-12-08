import { api, apiBlob, apiStream } from "$lib/api";
import { CHAT_MOCK } from "$lib/config";
import { mockChatApi } from "./mock";
import { parseSse } from "./sse";
import type {
    ChatEvent,
    DocumentInfo,
    ItemStatus,
    ModelInfo,
    ResourceKind,
    ResourceNode,
    ResourceRef,
    SequencedEvent,
    TurnRequest
} from "./types";

/** The `/api/chat` calls the UI makes. CHAT_PLAN.md §4 has the contract. */
export interface ChatApi {
    getModel(): Promise<ModelInfo>;
    /** Top-level nodes (Works). With a search text, matches of any kind, with their path. */
    searchResources(search: string, signal?: AbortSignal): Promise<ResourceNode[]>;
    children(kind: ResourceKind, id: string, signal?: AbortSignal): Promise<ResourceNode[]>;
    descendants(kind: ResourceKind, id: string): Promise<ResourceNode[]>;
    createSession(
        conversationId: string,
        resources: ResourceRef[]
    ): Promise<{ sessionId: string; items: ItemStatus[] }>;
    deleteSession(sessionId: string): Promise<void>;
    deleteConversation(
        conversationId: string,
        deleteUploads: boolean,
        sessionId: string | null
    ): Promise<void>;
    /** Adds resources to a session after creation (§2.8). Pre-processing starts at once. */
    addResources(sessionId: string, resources: ResourceRef[]): Promise<{ items: ItemStatus[] }>;
    /** Pre-processing state of the resources and documents of a session (§2.4). */
    getSession(sessionId: string): Promise<{ items: ItemStatus[] }>;
    /** Uploads one document. Pre-processing starts on the server and continues after the reply. */
    uploadDocument(
        sessionId: string,
        file: Blob,
        name: string
    ): Promise<{ documentId: string; status: ItemStatus["status"] }>;
    /** Starts a turn as a server job (§2.12). The events come from `turnEvents`. */
    startTurn(
        sessionId: string,
        idempotencyKey: string,
        request: TurnRequest,
        signal?: AbortSignal
    ): Promise<{ turnId: string }>;
    /** Replays the events after `after`, then streams live events until the turn ends. */
    turnEvents(
        sessionId: string,
        turnId: string,
        after: number,
        signal: AbortSignal
    ): AsyncIterable<SequencedEvent>;
    cancelTurn(sessionId: string, turnId: string): Promise<void>;
}

function sessionPath(sessionId: string): string {
    return `/api/chat/sessions/${encodeURIComponent(sessionId)}`;
}

function resourcePath(kind: ResourceKind, id: string): string {
    return `/api/chat/resources?${new URLSearchParams({ parentKind: kind, parentId: id })}`;
}

const httpChatApi: ChatApi = {
    getModel() {
        return api<ModelInfo>("/api/chat/model");
    },
    searchResources(search, signal) {
        const query = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
        return api<ResourceNode[]>(`/api/chat/resources${query}`, { signal });
    },
    children(kind, id, signal) {
        return api<ResourceNode[]>(resourcePath(kind, id), { signal });
    },
    descendants(kind, id) {
        return api<ResourceNode[]>(`${resourcePath(kind, id)}&descendants=true`);
    },
    createSession(conversationId, resources) {
        return api("/api/chat/sessions", {
            method: "POST",
            body: JSON.stringify({ conversationId, resources })
        });
    },
    deleteSession(sessionId) {
        return api(sessionPath(sessionId), { method: "DELETE" });
    },
    async deleteConversation(conversationId, deleteUploads) {
        await api(
            `/api/chat/conversations/${encodeURIComponent(conversationId)}?deleteUploads=${deleteUploads}`,
            {
                method: "DELETE"
            }
        );
    },
    addResources(sessionId, resources) {
        return api(`${sessionPath(sessionId)}/resources`, {
            method: "POST",
            body: JSON.stringify({ resources })
        });
    },
    getSession(sessionId) {
        return api(sessionPath(sessionId));
    },
    uploadDocument(sessionId, file, name) {
        const body = new FormData();
        body.append("file", file, name);
        return api(`${sessionPath(sessionId)}/documents`, { method: "POST", body });
    },
    startTurn(sessionId, idempotencyKey, request, signal) {
        return api(`${sessionPath(sessionId)}/turns`, {
            method: "POST",
            headers: { "Idempotency-Key": idempotencyKey },
            signal,
            body: JSON.stringify(request)
        });
    },
    async *turnEvents(sessionId, turnId, after, signal) {
        const stream = await apiStream(
            `${sessionPath(sessionId)}/turns/${encodeURIComponent(turnId)}/events?after=${after}`,
            { headers: { Accept: "text/event-stream" }, signal }
        );
        for await (const message of parseSse(stream)) {
            const seq = Number(message.id);
            if (!Number.isFinite(seq)) continue;
            const data: unknown = JSON.parse(message.data);
            // The `source` data is a Source, which has its own `type` field.
            const event =
                message.event === "source"
                    ? { type: "source", source: data }
                    : { ...(data as object), type: message.event };
            yield { ...(event as ChatEvent), seq };
        }
    },
    cancelTurn(sessionId, turnId) {
        return api(`${sessionPath(sessionId)}/turns/${encodeURIComponent(turnId)}/cancel`, {
            method: "POST"
        });
    }
};

export const chatApi: ChatApi = CHAT_MOCK ? mockChatApi : httpChatApi;

function documentPath(documentId: string): string {
    return `/api/chat/documents/${encodeURIComponent(documentId)}`;
}

export const getDocument = (documentId: string, signal: AbortSignal) =>
    api<DocumentInfo>(documentPath(documentId), { signal });

export const getDocumentContent = (documentId: string, signal: AbortSignal) =>
    apiBlob(`${documentPath(documentId)}/content`, { signal });
