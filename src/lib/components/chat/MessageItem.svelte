<script lang="ts">
    import { getI18n } from "$lib/i18n";

    import { openAttachment } from "$lib/chat/attachments";
    import { autonomyOption } from "$lib/chat/autonomy";
    import { processing } from "$lib/chat/processing.svelte";
    import { copyText } from "$lib/chat/clipboard";
    import { assistantText, resourceKey, type ChatMessage } from "$lib/chat/types";
    import AttachmentChip from "./AttachmentChip.svelte";
    import Markdown from "./Markdown.svelte";
    import ResourceIcon from "./ResourceIcon.svelte";
    import SourceList from "./SourceList.svelte";
    import StoredImage from "./StoredImage.svelte";
    import ToolStep from "./ToolStep.svelte";

    import CheckIcon from "@lucide/svelte/icons/check";
    import CopyIcon from "@lucide/svelte/icons/copy";
    import LoaderIcon from "@lucide/svelte/icons/loader-circle";
    import RefreshCwIcon from "@lucide/svelte/icons/refresh-cw";

    const i18n = getI18n();

    let {
        message,
        isLast,
        canRegenerate,
        reconnecting = false,
        sessionId = null,
        onregenerate
    }: {
        message: ChatMessage;
        isLast: boolean;
        canRegenerate: boolean;
        reconnecting?: boolean;
        /** For the pre-processing state of the attached documents. */
        sessionId?: string | null;
        onregenerate: () => void;
    } = $props();

    let copied = $state(false);
    let highlighted = $state<string | null>(null);

    const live = $derived(
        message.role === "assistant" &&
            (message.status === "queued" || message.status === "running")
    );

    async function copy() {
        if (message.role !== "assistant") return;
        try {
            await copyText(assistantText(message));
            copied = true;
            setTimeout(() => (copied = false), 1500);
        } catch (e) {
            console.warn(i18n.t("chat.copyAnswerError"), e);
        }
    }

    function showSource(sourceId: string) {
        if (message.role !== "assistant" || !message.sources.some((s) => s.id === sourceId)) return;
        document
            .getElementById(`source-${message.id}-${sourceId}`)
            ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        highlighted = sourceId;
        setTimeout(() => {
            if (highlighted === sourceId) highlighted = null;
        }, 2000);
    }
</script>

{#if message.role === "user"}
    <div class="flex flex-col items-end gap-2">
        {#if message.images.length > 0}
            <div class="flex max-w-[85%] flex-wrap justify-end gap-2">
                {#each message.images as image (image.id)}
                    <StoredImage {image} />
                {/each}
            </div>
        {/if}
        {#if message.documents.length > 0}
            <div class="flex max-w-[85%] flex-wrap justify-end gap-2">
                {#each message.documents as document (document.id)}
                    {@const status = document.documentId
                        ? processing.status(sessionId, document.documentId)
                        : undefined}
                    <AttachmentChip
                        name={document.name}
                        status={status?.status}
                        error={status?.error}
                        onopen={() => openAttachment(document)}
                    />
                {/each}
            </div>
        {/if}
        {#if message.resources.length > 0}
            <div class="flex max-w-[85%] flex-wrap justify-end gap-1">
                {#each message.resources as ref (resourceKey(ref))}
                    <span
                        class="badge max-w-56 preset-tonal"
                        title={[...ref.path, ref.label].join(" › ")}
                    >
                        <ResourceIcon kind={ref.kind} class="size-3.5" />
                        <span class="truncate">{ref.label}</span>
                    </span>
                {/each}
            </div>
        {/if}
        {#if message.text}
            <div
                class="max-w-[85%] rounded-container preset-tonal-primary px-4 py-2 break-words whitespace-pre-wrap"
            >
                {message.text}
            </div>
        {/if}
    </div>
{:else}
    <article class="flex flex-col" aria-busy={live}>
        {#if message.status === "queued"}
            <p class="flex items-center gap-2 text-sm opacity-70">
                <LoaderIcon class="size-4 animate-spin" />
                {i18n.t("chat.waiting")}
            </p>
        {/if}

        {#each message.steps as step, index (step.type === "tool" ? step.id : `text-${index}`)}
            {#if step.type === "text"}
                <Markdown
                    text={step.text}
                    streaming={live && index === message.steps.length - 1}
                    oncitation={showSource}
                />
            {:else}
                <ToolStep {step} active={live} />
            {/if}
        {/each}

        {#if message.status === "running" && message.steps.at(-1)?.type !== "tool"}
            <span class="mt-1 inline-block h-4 w-2 animate-pulse bg-current opacity-60"></span>
        {/if}

        {#if message.sources.length > 0}
            <SourceList
                sources={message.sources}
                messageId={message.id}
                conversationId={message.conversationId}
                {highlighted}
            />
        {/if}

        {#if live && reconnecting}
            <p class="mt-2 flex items-center gap-2 text-sm text-warning-600-400" role="status">
                <LoaderIcon class="size-4 animate-spin" />
                {i18n.t("chat.reconnecting")}
            </p>
        {/if}

        {#if message.status === "error" || message.status === "lost"}
            <div
                class="mt-2 flex flex-wrap items-center gap-2 rounded-base border border-error-500 px-3 py-2 text-sm"
                role="alert"
            >
                <span class="flex-1">{message.error ?? i18n.t("chat.answerFailed")}</span>
                {#if canRegenerate}
                    <button class="btn preset-tonal btn-sm" onclick={onregenerate}
                        >{i18n.t("common.retry")}</button
                    >
                {/if}
            </div>
        {:else if message.status === "stopped"}
            <p class="mt-2 text-xs opacity-60">{i18n.t("chat.answerStopped")}</p>
        {/if}

        {#if !live && message.status !== "error" && message.status !== "lost"}
            <div class="mt-1 flex items-center gap-1 text-xs opacity-70">
                <button
                    class="btn-icon btn-icon-sm hover:preset-tonal"
                    title={i18n.t("common.copy")}
                    aria-label={i18n.t("chat.copyAnswer")}
                    onclick={copy}
                >
                    {#if copied}
                        <CheckIcon class="size-4" />
                    {:else}
                        <CopyIcon class="size-4" />
                    {/if}
                </button>
                {#if isLast && canRegenerate}
                    <button
                        class="btn-icon btn-icon-sm hover:preset-tonal"
                        title={i18n.t("chat.regenerate")}
                        aria-label={i18n.t("chat.regenerateAnswer")}
                        onclick={onregenerate}
                    >
                        <RefreshCwIcon class="size-4" />
                    </button>
                {/if}
                <span
                    class="ml-1"
                    title={i18n.t(
                        `autonomy.${autonomyOption(message.autonomyLevel).value}.description`
                    )}
                >
                    {i18n.t(`autonomy.${autonomyOption(message.autonomyLevel).value}.name`)}
                </span>
            </div>
        {/if}
    </article>
{/if}
