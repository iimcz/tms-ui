<script lang="ts">
    import { getI18n } from "$lib/i18n";

    import type { ItemStatus } from "$lib/chat/types";

    import CheckIcon from "@lucide/svelte/icons/check";
    import FileTextIcon from "@lucide/svelte/icons/file-text";
    import PinIcon from "@lucide/svelte/icons/pin";
    import LoaderIcon from "@lucide/svelte/icons/loader-circle";
    import TriangleAlertIcon from "@lucide/svelte/icons/triangle-alert";
    import XIcon from "@lucide/svelte/icons/x";

    const i18n = getI18n();

    // One chip for an image or a document, in the composer or in a sent message.
    let {
        name,
        previewUrl,
        uploading = false,
        status,
        error,
        pinned = false,
        onpin,
        onopen,
        onremove
    }: {
        name: string;
        previewUrl?: string;
        uploading?: boolean;
        /** Pre-processing state from the server. Images have none. */
        status?: ItemStatus["status"];
        error?: string;
        pinned?: boolean;
        /** Shows a pin toggle (CHAT_PLAN.md §2.8). */
        onpin?: () => void;
        onopen?: () => void;
        onremove?: () => void;
    } = $props();

    const label = $derived(
        error
            ? error
            : uploading
              ? i18n.t("chat.uploading")
              : status === "processing"
                ? i18n.t("chat.preparing")
                : status === "failed"
                  ? i18n.t("chat.prepareFileError")
                  : status === "ready"
                    ? i18n.t("chat.ready")
                    : ""
    );
</script>

<div
    class="flex max-w-64 items-center gap-2 rounded-base border px-2 py-1 text-sm {error ||
    status === 'failed'
        ? 'border-error-500'
        : 'border-surface-300-700'}"
    title={label ? `${name} — ${label}` : name}
>
    <button
        type="button"
        class="flex min-w-0 flex-1 items-center gap-2 text-left"
        disabled={!onopen}
        onclick={onopen}
    >
        {#if previewUrl}
            <img src={previewUrl} alt="" class="size-8 shrink-0 rounded object-cover" />
        {:else}
            <FileTextIcon class="size-4 shrink-0 opacity-70" />
        {/if}
        <span class="truncate">{name}</span>
    </button>
    {#if uploading || status === "processing"}
        <LoaderIcon class="size-4 shrink-0 animate-spin opacity-70" aria-label={label} />
    {:else if error || status === "failed"}
        <TriangleAlertIcon class="size-4 shrink-0 text-error-500" aria-label={label} />
    {:else if status === "ready"}
        <CheckIcon class="size-4 shrink-0 text-success-600-400" aria-label={label} />
    {/if}
    {#if onpin}
        <button
            type="button"
            class="btn-icon size-5 shrink-0 btn-icon-sm {pinned
                ? 'text-primary-500'
                : 'opacity-50'}"
            title={pinned ? i18n.t("chat.pinnedHint") : i18n.t("chat.pinToConversation")}
            aria-label={pinned ? i18n.t("chat.unpin", { name }) : i18n.t("chat.pin", { name })}
            aria-pressed={pinned}
            onclick={onpin}
        >
            <PinIcon class="size-3.5 {pinned ? 'fill-current' : ''}" />
        </button>
    {/if}
    {#if onremove}
        <button
            type="button"
            class="btn-icon size-5 shrink-0 btn-icon-sm"
            aria-label={i18n.t("chat.remove", { name })}
            onclick={onremove}
        >
            <XIcon class="size-3.5" />
        </button>
    {/if}
</div>
