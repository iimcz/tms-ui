<script lang="ts">
    import { untrack } from "svelte";
    import {
        checkFile,
        deleteBlob,
        getBlob,
        isImage,
        openBlob,
        prepareImage,
        storeBlob,
        toStoredDocument,
        toStoredImage,
        type PendingAttachment
    } from "$lib/chat/attachments";
    import { chatApi } from "$lib/chat/api";
    import { newId } from "$lib/chat/ids";
    import { chatModel } from "$lib/chat/model.svelte";
    import { processing } from "$lib/chat/processing.svelte";
    import { withSession } from "$lib/chat/session";
    import type { SendInput } from "$lib/chat/turns.svelte";
    import { resourceKey, type ResourceRef } from "$lib/chat/types";
    import AttachmentChip from "./AttachmentChip.svelte";
    import ResourceIcon from "./ResourceIcon.svelte";
    import ResourcePickerDialog from "./ResourcePickerDialog.svelte";

    import LibraryIcon from "@lucide/svelte/icons/library-big";
    import LoaderIcon from "@lucide/svelte/icons/loader-circle";
    import PaperclipIcon from "@lucide/svelte/icons/paperclip";
    import PinIcon from "@lucide/svelte/icons/pin";
    import XIcon from "@lucide/svelte/icons/x";
    import SendIcon from "@lucide/svelte/icons/send-horizontal";
    import SquareIcon from "@lucide/svelte/icons/square";

    let {
        conversationId,
        sessionId,
        running,
        blocked = false,
        draft = $bindable(""),
        onimagecount,
        onsend,
        onstop
    }: {
        conversationId: string;
        sessionId: string | null;
        running: boolean;
        /** True when the context is full (CHAT_PLAN.md §2.6). */
        blocked?: boolean;
        draft?: string;
        /** Reports the number of images in the composer, for the context estimate. */
        onimagecount?: (count: number) => void;
        onsend: (input: SendInput) => void;
        onstop: () => void;
    } = $props();

    let attachments = $state<PendingAttachment[]>([]);
    /** Resources added after creation (CHAT_PLAN.md §2.8). */
    let resources = $state<{ ref: ResourceRef; pinned: boolean }[]>([]);
    let pickerOpen = $state(false);
    let notice = $state("");
    let fileInput = $state<HTMLInputElement>();

    const uploading = $derived(attachments.some((item) => item.state === "uploading"));
    const failed = $derived(attachments.some((item) => item.state === "failed"));
    const canSend = $derived(
        !running &&
            !blocked &&
            !uploading &&
            !failed &&
            (draft.trim().length > 0 || attachments.length > 0 || resources.length > 0)
    );

    const accept = $derived.by(() => {
        const model = chatModel.info;
        if (!model) return undefined;
        const images = model.supportsImages
            ? ["image/png", "image/jpeg", "image/webp", "image/gif"]
            : [];
        return [...images, ...model.acceptedDocumentTypes].join(",");
    });

    $effect(() => {
        onimagecount?.(attachments.filter((item) => item.kind === "image").length);
    });

    // The composer stays when the user opens another conversation. Unsent files of the old
    // conversation go away.
    $effect(() => {
        void conversationId;
        untrack(() => {
            for (const item of attachments) discard(item);
            attachments = [];
            resources = [];
            notice = "";
        });
    });

    /** Adds files from the picker, a paste or a drop. */
    export async function addFiles(files: Iterable<File>) {
        notice = "";
        for (const file of files) {
            const problem = checkFile(file, chatModel.info);
            if (problem) {
                notice = problem;
                continue;
            }
            if (isImage(file)) await addImage(file);
            else await addDocument(file);
        }
    }

    async function addImage(file: File) {
        try {
            const blob = await prepareImage(file);
            const blobId = await storeBlob(blob);
            attachments.push({
                id: newId(),
                kind: "image",
                name: file.name,
                mimeType: blob.type,
                size: blob.size,
                blobId,
                previewUrl: URL.createObjectURL(blob),
                documentId: null,
                state: "uploaded",
                pinned: false
            });
        } catch (e) {
            notice = `Cannot read the image "${file.name}": ${message(e)}`;
        }
    }

    async function addDocument(file: File) {
        const blobId = await storeBlob(file);
        const id = newId();
        attachments.push({
            id,
            kind: "document",
            name: file.name,
            mimeType: file.type,
            size: file.size,
            blobId,
            documentId: null,
            state: "uploading",
            pinned: false
        });
        await upload(id, file);
    }

    /** Uploads a document. Pre-processing starts on the server and does not block Send. */
    async function upload(id: string, file: Blob) {
        const forConversation = conversationId;
        const update = (patch: Partial<PendingAttachment>) => {
            const index = attachments.findIndex((item) => item.id === id);
            if (index >= 0) attachments[index] = { ...attachments[index], ...patch };
        };
        update({ state: "uploading", error: undefined });
        try {
            const name = attachments.find((item) => item.id === id)?.name ?? "document";
            const { session, result } = await withSession(forConversation, async (session) => ({
                session,
                result: await chatApi.uploadDocument(session, file, name)
            }));
            processing.set(session, [{ key: result.documentId, status: result.status }]);
            processing.watch(session);
            update({ state: "uploaded", documentId: result.documentId });
        } catch (e) {
            update({ state: "failed", error: `Upload failed: ${message(e)}` });
        }
    }

    async function retry(item: PendingAttachment) {
        const blob = await getBlob(item.blobId);
        if (blob) await upload(item.id, blob);
    }

    /** Adds resources and starts their pre-processing at once, before the message is sent. */
    async function addResources(refs: ResourceRef[]) {
        notice = "";
        const known = new Set(resources.map((item) => resourceKey(item.ref)));
        const added = refs.filter((ref) => !known.has(resourceKey(ref)));
        if (added.length === 0) return;
        resources.push(...added.map((ref) => ({ ref, pinned: false })));
        try {
            const refs = $state.snapshot(added);
            const { session, items } = await withSession(conversationId, async (session) => ({
                session,
                ...(await chatApi.addResources(session, refs))
            }));
            processing.set(session, items);
            processing.watch(session);
        } catch (e) {
            notice = `The server could not add the resources: ${message(e)}`;
        }
    }

    function togglePin(item: PendingAttachment) {
        const index = attachments.findIndex((other) => other.id === item.id);
        if (index >= 0) attachments[index] = { ...item, pinned: !item.pinned };
    }

    function remove(item: PendingAttachment) {
        attachments = attachments.filter((other) => other.id !== item.id);
        discard(item);
    }

    function discard(item: PendingAttachment) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
        deleteBlob(item.blobId).catch(() => {});
    }

    function send() {
        if (!canSend) return;
        const documents = attachments.filter((item) => item.kind === "document");
        const refs = $state.snapshot(resources);
        const input: SendInput = {
            text: draft.trim(),
            images: attachments.filter((item) => item.kind === "image").map(toStoredImage),
            documents: documents.filter((item) => !item.pinned).map(toStoredDocument),
            pinnedDocuments: documents.filter((item) => item.pinned).map(toStoredDocument),
            resources: refs.filter((item) => !item.pinned).map((item) => item.ref),
            pinnedResources: refs.filter((item) => item.pinned).map((item) => item.ref)
        };
        // The blobs now belong to the message or the conversation; only the preview URLs go.
        for (const item of attachments) if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
        attachments = [];
        resources = [];
        onsend(input);
        draft = "";
    }

    function onkeydown(event: KeyboardEvent) {
        // Enter sends; Shift+Enter adds a new line. Do not send while an IME composes text.
        if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
            event.preventDefault();
            send();
        }
    }

    function onpaste(event: ClipboardEvent) {
        const files = [...(event.clipboardData?.files ?? [])];
        if (files.length === 0) return;
        event.preventDefault();
        addFiles(files);
    }

    function onchange() {
        if (fileInput?.files) addFiles([...fileInput.files]);
        if (fileInput) fileInput.value = "";
    }

    function message(e: unknown): string {
        return e instanceof Error ? e.message : String(e);
    }
</script>

<form
    class="border-t border-surface-200-800 p-3"
    onsubmit={(event) => {
        event.preventDefault();
        send();
    }}
>
    <div
        class="mx-auto flex max-w-3xl flex-col gap-2 rounded-container border border-surface-300-700 bg-surface-50-950 p-2 focus-within:border-primary-500"
    >
        {#if attachments.length > 0 || resources.length > 0}
            <div class="flex flex-wrap gap-2 px-1 pt-1">
                {#each resources as item, index (resourceKey(item.ref))}
                    {@const status = processing.status(sessionId, resourceKey(item.ref))}
                    <div
                        class="flex max-w-64 items-center gap-2 rounded-base border px-2 py-1 text-sm {status?.status ===
                        'failed'
                            ? 'border-error-500'
                            : 'border-surface-300-700'}"
                        title={[...item.ref.path, item.ref.label].join(" › ")}
                    >
                        <ResourceIcon kind={item.ref.kind} class="size-4 opacity-70" />
                        <span class="truncate">{item.ref.label}</span>
                        {#if status?.status === "processing"}
                            <LoaderIcon
                                class="size-4 shrink-0 animate-spin opacity-70"
                                aria-label="Preparing on the server"
                            />
                        {/if}
                        <button
                            type="button"
                            class="btn-icon size-5 shrink-0 btn-icon-sm {item.pinned
                                ? 'text-primary-500'
                                : 'opacity-50'}"
                            title={item.pinned
                                ? "Pinned: goes with all later messages"
                                : "Pin to the conversation"}
                            aria-label={item.pinned
                                ? `Unpin ${item.ref.label}`
                                : `Pin ${item.ref.label}`}
                            aria-pressed={item.pinned}
                            onclick={() => (resources[index].pinned = !item.pinned)}
                        >
                            <PinIcon class="size-3.5 {item.pinned ? 'fill-current' : ''}" />
                        </button>
                        <button
                            type="button"
                            class="btn-icon size-5 shrink-0 btn-icon-sm"
                            aria-label="Remove {item.ref.label}"
                            onclick={() => resources.splice(index, 1)}
                        >
                            <XIcon class="size-3.5" />
                        </button>
                    </div>
                {/each}
                {#each attachments as item (item.id)}
                    {@const status = item.documentId
                        ? processing.status(sessionId, item.documentId)
                        : undefined}
                    <div class="flex items-center gap-1">
                        <AttachmentChip
                            name={item.name}
                            previewUrl={item.previewUrl}
                            uploading={item.state === "uploading"}
                            status={status?.status}
                            error={item.error ?? status?.error}
                            pinned={item.pinned}
                            onpin={item.kind === "document" ? () => togglePin(item) : undefined}
                            onopen={() => openBlob(item.blobId, item.name)}
                            onremove={() => remove(item)}
                        />
                        {#if item.state === "failed"}
                            <button
                                type="button"
                                class="btn preset-tonal btn-sm"
                                onclick={() => retry(item)}
                            >
                                Retry
                            </button>
                        {/if}
                    </div>
                {/each}
            </div>
        {/if}
        <div class="flex items-end gap-2">
            <input bind:this={fileInput} class="hidden" type="file" multiple {accept} {onchange} />
            <button
                type="button"
                class="btn-icon hover:preset-tonal"
                title="Attach files"
                aria-label="Attach files"
                onclick={() => fileInput?.click()}
            >
                <PaperclipIcon class="size-4" />
            </button>
            <button
                type="button"
                class="btn-icon hover:preset-tonal"
                title="Add resources"
                aria-label="Add resources"
                onclick={() => (pickerOpen = true)}
            >
                <LibraryIcon class="size-4" />
            </button>
            <textarea
                class="[field-sizing:content] max-h-48 min-h-10 flex-1 resize-none border-0 bg-transparent px-2 py-2 focus:ring-0"
                placeholder="Ask about the selected resources"
                aria-label="Message"
                rows="1"
                bind:value={draft}
                {onkeydown}
                {onpaste}></textarea>
            {#if running}
                <button
                    type="button"
                    class="btn-icon preset-filled-error-500"
                    title="Stop"
                    aria-label="Stop the answer"
                    onclick={onstop}
                >
                    <SquareIcon class="size-4" />
                </button>
            {:else}
                <button
                    type="submit"
                    class="btn-icon preset-filled-primary-500"
                    title="Send"
                    aria-label="Send"
                    disabled={!canSend}
                >
                    <SendIcon class="size-4" />
                </button>
            {/if}
        </div>
    </div>
    <p class="mx-auto mt-1 max-w-3xl px-2 text-xs opacity-50">
        {#if notice}
            <span class="text-error-500 opacity-100" role="alert">{notice}</span>
        {:else if uploading}
            Uploading. Send is available when the upload is complete.
        {:else}
            Enter sends. Shift+Enter adds a new line. Drop or paste files to attach them.
        {/if}
    </p>
</form>

<ResourcePickerDialog open={pickerOpen} onclose={() => (pickerOpen = false)} onadd={addResources} />
