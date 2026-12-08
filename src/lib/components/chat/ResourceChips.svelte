<script lang="ts">
    import { getI18n } from "$lib/i18n";

    import { Popover, Portal } from "@skeletonlabs/skeleton-svelte";
    import { openAttachment } from "$lib/chat/attachments";
    import { processing } from "$lib/chat/processing.svelte";
    import { resourceKey, type DocumentAttachment, type ResourceRef } from "$lib/chat/types";
    import AttachmentChip from "./AttachmentChip.svelte";
    import ResourceIcon from "./ResourceIcon.svelte";

    import LoaderIcon from "@lucide/svelte/icons/loader-circle";
    import PinIcon from "@lucide/svelte/icons/pin";
    import TriangleAlertIcon from "@lucide/svelte/icons/triangle-alert";
    import XIcon from "@lucide/svelte/icons/x";

    const i18n = getI18n();

    // The conversation scope in the header: base resources (fixed) and pinned items, which
    // the user can unpin (CHAT_PLAN.md §2.8).
    let {
        resources,
        pinned,
        pinnedDocuments,
        sessionId,
        onunpinresource,
        onunpindocument
    }: {
        resources: ResourceRef[];
        pinned: ResourceRef[];
        pinnedDocuments: DocumentAttachment[];
        sessionId: string | null;
        onunpinresource: (key: string) => void;
        onunpindocument: (attachmentId: string) => void;
    } = $props();

    const VISIBLE = 3;

    const all = $derived([...resources, ...pinned]);
    const hidden = $derived(all.length - VISIBLE);
</script>

{#snippet statusIcon(ref: ResourceRef)}
    {@const status = processing.status(sessionId, resourceKey(ref))}
    {#if status?.status === "processing"}
        <LoaderIcon class="size-3.5 shrink-0 animate-spin" aria-label={i18n.t("chat.preparing")} />
    {:else if status?.status === "failed"}
        <TriangleAlertIcon
            class="size-3.5 shrink-0 text-error-500"
            aria-label={status.error ?? i18n.t("chat.prepareResourceError")}
        />
    {/if}
{/snippet}

{#snippet chip(ref: ResourceRef, isPinned: boolean)}
    <span class="badge max-w-56 preset-tonal" title={[...ref.path, ref.label].join(" › ")}>
        <ResourceIcon kind={ref.kind} class="size-3.5" />
        <span class="truncate">{ref.label}</span>
        {#if isPinned}
            <PinIcon
                class="size-3 shrink-0 fill-current opacity-60"
                aria-label={i18n.t("chat.pinned")}
            />
        {/if}
        {@render statusIcon(ref)}
    </span>
{/snippet}

{#snippet group(label: string, refs: ResourceRef[], removable: boolean)}
    {#if refs.length > 0}
        <h3 class="mb-1 text-xs font-semibold uppercase opacity-60">{label}</h3>
        <ul class="mb-3 flex flex-col gap-1 last:mb-0">
            {#each refs as ref (resourceKey(ref))}
                <li class="flex items-start gap-2 text-sm">
                    <ResourceIcon kind={ref.kind} class="mt-0.5 size-4" />
                    <span class="min-w-0 flex-1">
                        <span class="block">{ref.label}</span>
                        {#if ref.path.length > 0}
                            <span class="block text-xs opacity-60">{ref.path.join(" › ")}</span>
                        {/if}
                    </span>
                    {@render statusIcon(ref)}
                    {#if removable}
                        <button
                            type="button"
                            class="btn-icon size-5 shrink-0 btn-icon-sm"
                            title={i18n.t("chat.unpinAction")}
                            aria-label={i18n.t("chat.unpin", { name: ref.label })}
                            onclick={() => onunpinresource(resourceKey(ref))}
                        >
                            <XIcon class="size-3.5" />
                        </button>
                    {/if}
                </li>
            {/each}
        </ul>
    {/if}
{/snippet}

<div class="flex min-w-0 flex-wrap items-center gap-1">
    {#each all.slice(0, VISIBLE) as ref, index (resourceKey(ref))}
        {@render chip(ref, index >= resources.length)}
    {/each}
    {#if pinnedDocuments.length > 0}
        <span class="badge preset-tonal" title={i18n.t("chat.pinnedFiles")}>
            <PinIcon class="size-3 fill-current opacity-60" />
            {i18n.t("chat.fileCount", { count: pinnedDocuments.length })}
        </span>
    {/if}
    {#if all.length > 0 || pinnedDocuments.length > 0}
        <Popover>
            <Popover.Trigger class="badge preset-tonal hover:preset-tonal-primary">
                {hidden > 0 ? i18n.t("chat.more", { count: hidden }) : i18n.t("common.details")}
            </Popover.Trigger>
            <Portal>
                <Popover.Positioner class="z-50">
                    <Popover.Content
                        class="max-h-96 w-80 overflow-y-auto card preset-filled-surface-100-900 p-4 shadow-xl"
                    >
                        {@render group(i18n.t("chat.baseResources"), resources, false)}
                        {@render group(i18n.t("chat.pinned"), pinned, true)}
                        {#if pinnedDocuments.length > 0}
                            <h3 class="mb-1 text-xs font-semibold uppercase opacity-60">
                                {i18n.t("chat.pinnedFiles")}
                            </h3>
                            <div class="flex flex-col gap-1">
                                {#each pinnedDocuments as document (document.id)}
                                    {@const status = document.documentId
                                        ? processing.status(sessionId, document.documentId)
                                        : undefined}
                                    <AttachmentChip
                                        name={document.name}
                                        status={status?.status}
                                        error={status?.error}
                                        onopen={() => openAttachment(document)}
                                        onremove={() => onunpindocument(document.id)}
                                    />
                                {/each}
                            </div>
                        {/if}
                    </Popover.Content>
                </Popover.Positioner>
            </Portal>
        </Popover>
    {/if}
</div>
