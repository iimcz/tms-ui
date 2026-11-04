// Data model of the Assistant. See CHAT_PLAN.md §5.

export type ResourceKind = "work" | "workVersion" | "paratext";

export type AutonomyLevel = "strict" | "balanced" | "open";

export const DEFAULT_AUTONOMY_LEVEL: AutonomyLevel = "balanced";

/** A Work, Work version or Paratext from the archive system (mas-asec). */
export interface ResourceRef {
    kind: ResourceKind;
    /** Guid for works and versions, integer as text for paratexts. */
    id: string;
    label: string;
    /** Labels of the ancestors, for display without a call to the archive. */
    path: string[];
    /** The server expands the reference to all descendants, also ones added later. */
    includeDescendants: boolean;
}

/** A node of the resource tree, as `GET /api/chat/resources` returns it. */
export interface ResourceNode {
    kind: ResourceKind;
    id: string;
    label: string;
    hasChildren: boolean;
    /** Labels of the ancestors. Set on search results only, which show without their tree. */
    path?: string[];
}

export type ProcessingStatus = "processing" | "ready" | "failed";

/** Pre-processing state of one resource or document in a chat session. */
export interface ItemStatus {
    /** `<kind>:<id>` for resources, the document id for documents. */
    key: string;
    status: ProcessingStatus;
    error?: string;
}

/** The unique key of a resource. The same Paratext has the same key in each tree position. */
export function resourceKey(resource: { kind: ResourceKind; id: string }): string {
    return `${resource.kind}:${resource.id}`;
}

export interface Usage {
    promptTokens: number;
    completionTokens: number;
    contextWindow: number;
}

export interface ImageAttachment {
    id: string;
    kind: "image";
    name: string;
    mimeType: string;
    blobId: string;
}

export interface DocumentAttachment {
    id: string;
    kind: "document";
    name: string;
    mimeType: string;
    size: number;
    /** The original file. The client uploads it again if the server loses the chat session. */
    blobId: string;
    /** Server id; null until the upload completes. */
    documentId: string | null;
}

export interface Conversation {
    id: string;
    title: string;
    /** Server chat session; null until the server creates it. */
    sessionId: string | null;
    autonomyLevel: AutonomyLevel;
    /** Base resources, fixed after creation. */
    resources: ResourceRef[];
    pinnedResources: ResourceRef[];
    pinnedDocuments: DocumentAttachment[];
    createdAt: string;
    updatedAt: string;
    lastUsage: Usage | null;
}

export interface ToolCall {
    id: string;
    name: string;
    arguments: string;
}

export interface Source {
    /** Unique in the turn, for example "1". The answer text cites it as `[1]`. */
    id: string;
    type: "document" | "resource" | "web" | "model";
    confidence: "high" | "medium" | "low";
    title: string;
    url?: string;
    documentId?: string;
    resourceKey?: string;
    location?: string;
    snippet?: string;
}

export interface UserMessage {
    id: string;
    conversationId: string;
    role: "user";
    text: string;
    images: ImageAttachment[];
    documents: DocumentAttachment[];
    resources: ResourceRef[];
    createdAt: string;
}

export type AssistantStatus = "queued" | "running" | "done" | "stopped" | "lost" | "error";

export interface AssistantMessage {
    id: string;
    conversationId: string;
    role: "assistant";
    text: string;
    toolCalls: ToolCall[];
    sources: Source[];
    turnId: string | null;
    lastEventSeq: number;
    autonomyLevel: AutonomyLevel;
    status: AssistantStatus;
    error?: string;
    createdAt: string;
}

export interface ToolMessage {
    id: string;
    conversationId: string;
    role: "tool";
    toolCallId: string;
    name: string;
    content: string;
    isError: boolean;
    createdAt: string;
}

export type ChatMessage = UserMessage | AssistantMessage | ToolMessage;
