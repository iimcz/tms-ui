<script lang="ts">
    import { getI18n } from "$lib/i18n";

    import { page } from "$app/state";
    import { getDocument, getDocumentContent } from "$lib/chat/api";
    import type { DocumentInfo } from "$lib/chat/types";

    const i18n = getI18n();

    let document = $state<DocumentInfo | null>(null);
    let downloadUrl = $state("");
    let error = $state("");

    $effect(() => {
        const id = page.params.documentId;
        if (!id) return;
        const controller = new AbortController();
        let url = "";
        document = null;
        downloadUrl = "";
        error = "";
        void (async () => {
            try {
                const metadata = await getDocument(id, controller.signal);
                if (controller.signal.aborted) return;
                document = metadata;
                const content = await getDocumentContent(id, controller.signal);
                if (controller.signal.aborted) return;
                url = URL.createObjectURL(content);
                downloadUrl = url;
            } catch (cause) {
                if (!controller.signal.aborted) {
                    error =
                        cause instanceof Error ? cause.message : i18n.t("chat.openDocumentError");
                }
            }
        })();
        return () => {
            controller.abort();
            if (url) URL.revokeObjectURL(url);
        };
    });
</script>

<svelte:head>
    <title
        >{i18n.t("app.documentTitle", { title: document?.title ?? i18n.t("chat.document") })}</title
    >
</svelte:head>

<section
    class="flex h-full flex-col gap-4 overflow-auto rounded-container border border-surface-200-800 p-6"
>
    {#if document}
        <div class="flex flex-wrap items-center justify-between gap-3">
            <h1 class="text-xl font-semibold">{document.title}</h1>
            {#if downloadUrl}
                <!-- eslint-disable svelte/no-navigation-without-resolve -->
                <a
                    class="btn preset-filled-primary-500"
                    href={downloadUrl}
                    download={document.originalFilename}
                >
                    {i18n.t("chat.downloadOriginal")}
                </a>
                <!-- eslint-enable svelte/no-navigation-without-resolve -->
            {/if}
        </div>
        {#if document.origin === "user_upload"}
            <span class="badge w-fit preset-tonal-warning">{i18n.t("chat.userUpload")}</span>
        {/if}
        {#if document.status === "processing"}
            <p class="text-sm opacity-70">{i18n.t("chat.indexing")}</p>
        {:else if document.status === "failed"}
            <p class="text-sm text-error-500">{document.error ?? i18n.t("chat.indexingError")}</p>
        {/if}
        {#if downloadUrl && document.mediaType === "application/pdf"}
            <iframe class="min-h-96 flex-1" title={document.title} src={downloadUrl}></iframe>
        {/if}
    {/if}
    {#if error}
        <p class="text-sm text-error-500" role="alert">{error}</p>
    {:else if !document}
        <p role="status">{i18n.t("chat.loadingDocument")}</p>
    {/if}
</section>
