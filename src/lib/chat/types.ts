// Data model of the Assistant. See CHAT_PLAN.md §5.

export type ResourceKind = "work" | "workVersion" | "paratext" | "digitalObject" | "archiveGroup";

export type AutonomyLevel = "strict" | "balanced" | "open";

export const DEFAULT_AUTONOMY_LEVEL: AutonomyLevel = "balanced";

/** A resource selected from the archive. */
export interface ResourceRef {
    kind: Exclude<ResourceKind, "archiveGroup">;
    /** Catalogue record ID as text. Older work and version references may use GUIDs. */
    id: string;
    label: string;
    /** Labels of the ancestors, for display without a call to the archive. */
    path: string[];
    /** Retained for references saved by older clients. */
    includeDescendants: boolean;
}

/** A node of the resource tree, as `GET /api/chat/resources` returns it. */
export interface ResourceNode {
    kind: ResourceKind;
    id: string;
    label: string;
    hasChildren: boolean;
    selectable?: boolean;
    /** Unique resource keys of the selectable leaves under a branch. */
    leafKeys?: string[];
    /** Ancestor labels, relative to the branch when listing its descendants. */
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

/** The model behind the chat, as `GET /api/chat/model` returns it. */
export interface ModelInfo {
    model: string;
    contextWindow: number;
    supportsImages: boolean;
    /** MIME types and file extensions, for the file picker `accept` value. */
    acceptedDocumentTypes: string[];
    maxDocumentBytes: number;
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
    /** The image data, in turn requests only. The stored copy has the blob instead. */
    dataUrl?: string;
}

export interface DocumentAttachment {
    id: string;
    kind: "document";
    name: string;
    mimeType: string;
    size: number;
    /** Local original for attachments created before server-side document storage. */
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

export interface Source {
    /** Unique in the turn, for example "1". The answer text cites it as `[1]`. */
    id: string;
    type: "document" | "resource" | "web" | "model";
    confidence: "high" | "medium" | "low";
    title: string;
    url?: string;
    documentId?: string;
    origin?: "archive" | "user_upload";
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

export interface TextStep {
    type: "text";
    text: string;
}

/** A tool call that the server ran during the turn, with its result. */
export interface ToolStep {
    type: "tool";
    id: string;
    name: string;
    /** JSON text, as the model wrote it. */
    arguments: string;
    result?: string;
    isError?: boolean;
    /** The last `tool_progress` report while the tool runs. */
    progress?: { message: string; percent?: number };
    startedAt: string;
    endedAt?: string;
}

/**
 * One turn of the assistant. The steps keep the order of text and tool calls. The server
 * converts them to OpenAI messages (assistant with tool_calls, tool, assistant).
 */
export interface AssistantMessage {
    id: string;
    conversationId: string;
    role: "assistant";
    steps: (TextStep | ToolStep)[];
    sources: Source[];
    turnId: string | null;
    /** The last applied event. A reconnect asks for the events after it (§2.12). */
    lastEventSeq: number;
    autonomyLevel: AutonomyLevel;
    status: AssistantStatus;
    /** Retained until the server acknowledges the idempotent submission. */
    submission?: TurnRequest;
    cancelRequested?: boolean;
    error?: string;
    createdAt: string;
}

export type ChatMessage = UserMessage | AssistantMessage;

/** The text of an assistant message, without the tool calls. */
export function assistantText(message: AssistantMessage): string {
    return message.steps
        .filter((step): step is TextStep => step.type === "text")
        .map((step) => step.text)
        .join("\n\n");
}

/** Events of a turn (CHAT_PLAN.md §2.2). `seq` comes from the SSE `id:` field. */
export type ChatEvent =
    | { type: "turn"; turnId: string; state: "queued" | "running" }
    | { type: "text"; delta: string }
    | { type: "source"; source: Source }
    | { type: "tool_call"; id: string; name: string; arguments: string }
    | { type: "tool_progress"; id: string; message: string; percent?: number }
    | { type: "tool_result"; id: string; content: string; isError: boolean }
    | ({ type: "usage" } & Usage)
    | { type: "error"; message: string; code?: string }
    | { type: "done" }
    /** The turn ended because of a cancel request, from any tab. */
    | { type: "cancelled" };

export type SequencedEvent = ChatEvent & { seq: number };

export interface TurnRequest {
    autonomyLevel: AutonomyLevel;
    /** Conversation scope: base and pinned resources. */
    resources: ResourceRef[];
    documentIds: string[];
    messages: ChatMessage[];
}

export interface DocumentInfo {
    documentId: string;
    title: string;
    originalFilename: string;
    mediaType: string;
    origin: "archive" | "user_upload";
    status: ProcessingStatus;
    error?: string;
}
