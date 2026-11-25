<script lang="ts">
    import { page } from "$app/state";
    import { getDocument, getDocumentContent } from "$lib/chat/api";
    import type { DocumentInfo } from "$lib/chat/types";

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
                    error = cause instanceof Error ? cause.message : "Could not open the document.";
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
    <title>{document?.title ?? "Document"} · TMS</title>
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
                    Download original
                </a>
                <!-- eslint-enable svelte/no-navigation-without-resolve -->
            {/if}
        </div>
        {#if document.origin === "user_upload"}
            <span class="badge w-fit preset-tonal-warning">User upload · unverified</span>
        {/if}
        {#if document.status === "processing"}
            <p class="text-sm opacity-70">Indexing in progress.</p>
        {:else if document.status === "failed"}
            <p class="text-sm text-error-500">{document.error ?? "Indexing failed."}</p>
        {/if}
        {#if downloadUrl && document.mediaType === "application/pdf"}
            <iframe class="min-h-96 flex-1" title={document.title} src={downloadUrl}></iframe>
        {/if}
    {/if}
    {#if error}
        <p class="text-sm text-error-500" role="alert">{error}</p>
    {:else if !document}
        <p role="status">Loading document…</p>
    {/if}
</section>
