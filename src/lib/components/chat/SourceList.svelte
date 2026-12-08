<script lang="ts">
    import { getI18n } from "$lib/i18n";

    import { goto } from "$app/navigation";
    import { resolve } from "$app/paths";
    import { CHAT_MOCK } from "$lib/config";
    import { findDocument, openBlob } from "$lib/chat/attachments";
    import { CONFIDENCE_PRESETS } from "$lib/chat/autonomy";
    import { safeUrl } from "$lib/chat/markdown";
    import type { Source } from "$lib/chat/types";

    import BookIcon from "@lucide/svelte/icons/book";
    import FileTextIcon from "@lucide/svelte/icons/file-text";
    import GlobeIcon from "@lucide/svelte/icons/globe";
    import SparklesIcon from "@lucide/svelte/icons/sparkles";

    const i18n = getI18n();

    let {
        sources,
        messageId,
        conversationId,
        highlighted
    }: {
        sources: Source[];
        messageId: string;
        conversationId: string;
        highlighted: string | null;
    } = $props();

    let error = $state("");

    /** Opens the original file of a document source from IndexedDB (CHAT_PLAN.md §2.11). */
    async function openDocument(documentId: string) {
        error = "";
        try {
            const document = await findDocument(conversationId, documentId);
            if (document && (CHAT_MOCK || !document.documentId))
                await openBlob(document.blobId, document.name);
            else if (CHAT_MOCK) throw new Error(i18n.t("chat.fileUnavailable"));
            else await goto(resolve(`/chat/documents/${encodeURIComponent(documentId)}`));
        } catch (e) {
            error = e instanceof Error ? e.message : String(e);
        }
    }

    const icons = {
        document: FileTextIcon,
        resource: BookIcon,
        web: GlobeIcon,
        model: SparklesIcon
    };
</script>

<section class="mt-3 border-t border-surface-200-800 pt-3" aria-label={i18n.t("chat.sources")}>
    <h3 class="mb-2 text-xs font-semibold uppercase opacity-60">{i18n.t("chat.sources")}</h3>
    <ol class="flex flex-col gap-2">
        {#each sources as source (source.id)}
            {@const Icon = icons[source.type]}
            {@const url = source.type === "web" ? safeUrl(source.url) : null}
            <li
                id="source-{messageId}-{source.id}"
                class="flex gap-2 rounded-base p-1 text-sm transition-colors {highlighted ===
                source.id
                    ? 'preset-tonal-primary'
                    : ''}"
            >
                <span class="badge h-5 min-w-5 preset-tonal px-1 text-xs">{source.id}</span>
                <Icon class="mt-0.5 size-4 shrink-0 opacity-70" />
                <div class="min-w-0 flex-1">
                    <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                        {#if source.type === "model"}
                            <span>{i18n.t("chat.modelKnowledgeUnverified")}</span>
                        {:else if url}
                            <!-- External page: resolve() is for app routes only. -->
                            <!-- eslint-disable svelte/no-navigation-without-resolve -->
                            <a
                                class="text-primary-500 hover:underline"
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer">{source.title}</a
                            >
                            <!-- eslint-enable svelte/no-navigation-without-resolve -->
                        {:else if source.type === "document" && source.documentId}
                            {@const documentId = source.documentId}
                            {#if CHAT_MOCK || !source.origin}
                                <button
                                    type="button"
                                    class="text-left text-primary-500 hover:underline"
                                    onclick={() => openDocument(documentId)}>{source.title}</button
                                >
                            {:else}
                                <a
                                    class="text-primary-500 hover:underline"
                                    href={resolve(
                                        `/chat/documents/${encodeURIComponent(documentId)}`
                                    )}>{source.title}</a
                                >
                            {/if}
                        {:else}
                            <span>{source.title}</span>
                        {/if}
                        {#if source.location}
                            <span class="text-xs opacity-60">{source.location}</span>
                        {/if}
                        {#if source.origin === "user_upload"}
                            <span class="badge preset-tonal-warning text-xs"
                                >{i18n.t("chat.userUpload")}</span
                            >
                        {:else}
                            <span class="badge text-xs {CONFIDENCE_PRESETS[source.confidence]}">
                                {i18n.t(`chat.confidence.${source.confidence}`)}
                            </span>
                        {/if}
                    </div>
                    {#if source.snippet}
                        <details class="mt-1">
                            <summary class="cursor-pointer text-xs opacity-60"
                                >{i18n.t("chat.quote")}</summary
                            >
                            <blockquote class="mt-1 border-l-2 border-surface-300-700 pl-2 text-xs">
                                {source.snippet}
                            </blockquote>
                        </details>
                    {/if}
                </div>
            </li>
        {/each}
    </ol>
    {#if error}
        <p class="mt-1 text-xs text-error-500" role="alert">{error}</p>
    {/if}
</section>
