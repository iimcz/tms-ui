<script lang="ts">
    import { getI18n, translateKnown } from "$lib/i18n";

    import { onMount } from "svelte";
    import { resolve } from "$app/paths";
    import { api } from "$lib/api";

    const i18n = getI18n();

    interface Upload {
        documentId: string;
        originalFilename: string;
        uploader: string | null;
        uploaderId: string | null;
        conversationId: string | null;
        createdAt: string;
        status: "processing" | "ready" | "failed" | "removing" | "removed";
        error: string | null;
    }

    const endpoint = "/api/admin/uploads";
    let uploads = $state<Upload[]>([]);
    let busy = $state(false);
    let loaded = $state(false);
    let error = $state("");

    async function load() {
        busy = true;
        error = "";
        try {
            uploads = await api<Upload[]>(endpoint);
            loaded = true;
        } catch (cause) {
            error = cause instanceof Error ? cause.message : i18n.t("uploads.loadError");
        } finally {
            busy = false;
        }
    }

    async function remove(upload: Upload) {
        if (!confirm(i18n.t("uploads.deleteConfirm", { name: upload.originalFilename }))) return;
        busy = true;
        error = "";
        try {
            await api(`${endpoint}/${encodeURIComponent(upload.documentId)}`, { method: "DELETE" });
            await load();
        } catch (cause) {
            error = cause instanceof Error ? cause.message : i18n.t("uploads.deleteError");
        } finally {
            busy = false;
        }
    }

    onMount(() => {
        void load();
    });
</script>

<svelte:head><title>{i18n.t("uploads.title")}</title></svelte:head>

<section class="space-y-4">
    <div class="flex items-center justify-between gap-3">
        <h1 class="text-2xl font-semibold">{i18n.t("nav.uploads")}</h1>
        <button class="btn preset-tonal" disabled={busy} onclick={load}
            >{i18n.t("common.refresh")}</button
        >
    </div>
    {#if error}
        <p class="text-error-500" role="alert">{error}</p>
    {/if}
    {#if uploads.length}
        <div class="overflow-x-auto">
            <table class="table">
                <thead
                    ><tr
                        ><th>{i18n.t("uploads.filename")}</th><th>{i18n.t("uploads.uploader")}</th
                        ><th>{i18n.t("uploads.chatId")}</th><th>{i18n.t("uploads.uploaded")}</th><th
                            >{i18n.t("common.status")}</th
                        ><th>{i18n.t("common.action")}</th></tr
                    ></thead
                >
                <tbody>
                    {#each uploads as upload (upload.documentId)}
                        {@const canOpen =
                            upload.status !== "removing" && upload.status !== "removed"}
                        <tr>
                            <td>
                                {#if canOpen}
                                    <a
                                        class="text-primary-500 hover:underline"
                                        href={resolve(
                                            `/chat/documents/${encodeURIComponent(upload.documentId)}`
                                        )}
                                    >
                                        {upload.originalFilename}
                                    </a>
                                {:else}
                                    {upload.originalFilename}
                                {/if}
                            </td>
                            <td
                                >{upload.uploader ??
                                    upload.uploaderId ??
                                    i18n.t("common.unknown")}</td
                            >
                            <td>{upload.conversationId}</td>
                            <td>{new Date(upload.createdAt).toLocaleString(i18n.locale)}</td>
                            <td title={upload.error ?? undefined}
                                >{translateKnown(
                                    i18n,
                                    `uploads.status.${upload.status}`,
                                    upload.status
                                )}</td
                            >
                            <td>
                                {#if canOpen}
                                    <button
                                        class="btn preset-tonal-error btn-sm"
                                        disabled={busy}
                                        onclick={() => remove(upload)}
                                        >{i18n.t("common.delete")}</button
                                    >
                                {/if}
                            </td>
                        </tr>
                    {/each}
                </tbody>
            </table>
        </div>
    {:else if loaded}
        <p class="text-sm opacity-70">{i18n.t("uploads.empty")}</p>
    {/if}
</section>
