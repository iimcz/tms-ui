import { api } from "$lib/api";
import { CHAT_MOCK } from "$lib/config";
import { mockChatApi } from "./mock";
import type { ItemStatus, ResourceKind, ResourceNode, ResourceRef } from "./types";

/** The `/api/chat` calls the UI makes. CHAT_PLAN.md §4 has the contract. */
export interface ChatApi {
    /** Top-level nodes (Works). With a search text, matches of any kind, with their path. */
    searchResources(search: string, signal?: AbortSignal): Promise<ResourceNode[]>;
    children(kind: ResourceKind, id: string, signal?: AbortSignal): Promise<ResourceNode[]>;
    createSession(resources: ResourceRef[]): Promise<{ sessionId: string; items: ItemStatus[] }>;
    deleteSession(sessionId: string): Promise<void>;
}

const httpChatApi: ChatApi = {
    searchResources(search, signal) {
        const query = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
        return api<ResourceNode[]>(`/api/chat/resources${query}`, { signal });
    },
    children(kind, id, signal) {
        const query = `?parentKind=${encodeURIComponent(kind)}&parentId=${encodeURIComponent(id)}`;
        return api<ResourceNode[]>(`/api/chat/resources${query}`, { signal });
    },
    createSession(resources) {
        return api("/api/chat/sessions", {
            method: "POST",
            body: JSON.stringify({ resources })
        });
    },
    deleteSession(sessionId) {
        return api(`/api/chat/sessions/${encodeURIComponent(sessionId)}`, { method: "DELETE" });
    }
};

export const chatApi: ChatApi = CHAT_MOCK ? mockChatApi : httpChatApi;
