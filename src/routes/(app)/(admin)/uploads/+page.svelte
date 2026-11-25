<script lang="ts">
    import { onMount } from "svelte";
    import { resolve } from "$app/paths";
    import { api } from "$lib/api";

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
            error = cause instanceof Error ? cause.message : "Could not load uploads.";
        } finally {
            busy = false;
        }
    }

    async function remove(upload: Upload) {
        if (
            !confirm(
                `Delete “${upload.originalFilename}” from shared documents? Existing citations will stop opening.`
            )
        )
            return;
        busy = true;
        error = "";
        try {
            await api(`${endpoint}/${encodeURIComponent(upload.documentId)}`, { method: "DELETE" });
            await load();
        } catch (cause) {
            error = cause instanceof Error ? cause.message : "Could not delete the upload.";
        } finally {
            busy = false;
        }
    }

    onMount(() => {
        void load();
    });
</script>

<svelte:head><title>Shared uploads · TMS</title></svelte:head>

<section class="space-y-4">
    <div class="flex items-center justify-between gap-3">
        <h1 class="text-2xl font-semibold">Shared uploads</h1>
        <button class="btn preset-tonal" disabled={busy} onclick={load}>Refresh</button>
    </div>
    {#if error}
        <p class="text-error-500" role="alert">{error}</p>
    {/if}
    {#if uploads.length}
        <div class="overflow-x-auto">
            <table class="table">
                <thead
                    ><tr
                        ><th>Filename</th><th>Uploader</th><th>Chat ID</th><th>Uploaded</th><th
                            >Status</th
                        ><th>Action</th></tr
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
                            <td>{upload.uploader ?? upload.uploaderId ?? "Unknown"}</td>
                            <td>{upload.conversationId}</td>
                            <td>{new Date(upload.createdAt).toLocaleString()}</td>
                            <td class="capitalize" title={upload.error ?? undefined}
                                >{upload.status}</td
                            >
                            <td>
                                {#if canOpen}
                                    <button
                                        class="btn preset-tonal-error btn-sm"
                                        disabled={busy}
                                        onclick={() => remove(upload)}>Delete</button
                                    >
                                {/if}
                            </td>
                        </tr>
                    {/each}
                </tbody>
            </table>
        </div>
    {:else if loaded}
        <p class="text-sm opacity-70">No shared uploads.</p>
    {/if}
</section>
