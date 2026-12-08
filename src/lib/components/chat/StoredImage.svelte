<script lang="ts">
    import { getI18n } from "$lib/i18n";

    import { getBlob, openBlob } from "$lib/chat/attachments";
    import type { ImageAttachment } from "$lib/chat/types";

    const i18n = getI18n();

    // An image of a sent message, loaded from IndexedDB.
    let { image }: { image: ImageAttachment } = $props();

    let url = $state<string | null>(null);
    let missing = $state(false);

    $effect(() => {
        const blobId = image.blobId;
        let objectUrl: string | null = null;
        let current = true;
        getBlob(blobId).then((blob) => {
            if (!current) return;
            if (!blob) {
                missing = true;
                return;
            }
            objectUrl = URL.createObjectURL(blob);
            url = objectUrl;
        });
        return () => {
            current = false;
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    });
</script>

{#if url}
    <button
        type="button"
        class="overflow-hidden rounded-base"
        title={i18n.t("chat.openImage", { name: image.name })}
        onclick={() => openBlob(image.blobId, image.name)}
    >
        <img src={url} alt={image.name} class="max-h-48 max-w-64 object-contain" />
    </button>
{:else if missing}
    <span class="badge preset-tonal text-xs">{image.name} {i18n.t("chat.imageUnavailable")}</span>
{/if}
