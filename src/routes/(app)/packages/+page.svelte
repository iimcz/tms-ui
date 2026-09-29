<script lang="ts">
    import { onMount } from "svelte";
    import { api, type PackagePublicationStatus, type PublicationStatus } from "$lib/api";

    let packages = $state<PackagePublicationStatus[]>([]);
    let loading = $state(true);
    let error = $state("");

    let packageId = $state("");
    let status = $state<PublicationStatus>("Visible");

    async function refresh() {
        error = "";
        try {
            packages = await api<PackagePublicationStatus[]>("/api/packages");
        } catch (e) {
            error = message(e);
        } finally {
            loading = false;
        }
    }

    onMount(refresh);

    async function submit(event: SubmitEvent) {
        event.preventDefault();
        const id = packageId.trim();
        if (!id) return;
        await setStatus(id, status);
        if (!error) packageId = "";
    }

    async function setStatus(id: string, next: PublicationStatus) {
        error = "";
        try {
            await api(`/api/packages/${encodeURIComponent(id)}/status`, {
                method: "PUT",
                body: JSON.stringify({ status: next })
            });
            await refresh();
        } catch (e) {
            error = message(e);
        }
    }

    async function remove(pkg: PackagePublicationStatus) {
        if (!confirm(`Remove the publication status of "${pkg.packageId}"?`)) return;
        error = "";
        try {
            await api(`/api/packages/${encodeURIComponent(pkg.packageId)}`, { method: "DELETE" });
            await refresh();
        } catch (e) {
            error = message(e);
        }
    }

    function message(e: unknown): string {
        return e instanceof Error ? e.message : String(e);
    }

    function formatDate(value: string): string {
        return new Date(value).toLocaleString();
    }
</script>

<svelte:head>
    <title>Publication Status — TMS Admin</title>
</svelte:head>

<div class="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
    <h1 class="text-2xl font-bold">Publication Status</h1>
</div>

{#if error}
    <div
        class="mb-6 rounded border border-error-400 bg-error-300-700 px-4 py-2 text-sm text-error-50"
        role="alert"
    >
        {error}
    </div>
{/if}

<form
    class="mb-6 divide-y divide-surface-200-800 card preset-filled-surface-100-900"
    onsubmit={submit}
>
    <header class="p-4">
        <h2 class="h5">Set package status</h2>
    </header>
    <article class="grid grid-cols-1 gap-4 p-4 md:grid-cols-[minmax(0px,_1fr)_auto]">
        <label class="label">
            <span class="label-text">Package id</span>
            <input
                class="input"
                type="text"
                bind:value={packageId}
                placeholder="e.g. my-game-1.2.3"
                required
            />
        </label>
        <label class="label">
            <span class="label-text">Status</span>
            <select class="select" bind:value={status}>
                <option value="Visible">Visible</option>
                <option value="Hidden">Hidden</option>
            </select>
        </label>
    </article>
    <footer class="flex justify-end p-4">
        <button type="submit" class="btn preset-filled-primary-500">Set status</button>
    </footer>
</form>

{#if loading}
    <p class="py-16 text-center opacity-60">Loading…</p>
{:else if packages.length === 0}
    <div
        class="flex h-64 items-center justify-center rounded-lg border border-surface-200-800 bg-surface-100-900 text-lg opacity-60"
    >
        No packages tracked yet.
    </div>
{:else}
    <div class="table-wrap card preset-filled-surface-100-900">
        <table class="table table-zebra">
            <thead>
                <tr>
                    <th>Package</th>
                    <th>Status</th>
                    <th>Updated</th>
                    <th class="text-right!">Actions</th>
                </tr>
            </thead>
            <tbody class="[&>tr]:hover:preset-tonal-primary">
                {#each packages as pkg (pkg.id)}
                    <tr>
                        <td>{pkg.packageId}</td>
                        <td>
                            <span
                                class="badge {pkg.status === 'Visible'
                                    ? 'preset-tonal-success'
                                    : 'preset-tonal-warning'}"
                            >
                                {pkg.status}
                            </span>
                        </td>
                        <td>{formatDate(pkg.updatedAt)}</td>
                        <td class="text-right">
                            <span class="flex justify-end gap-2">
                                <button
                                    class="btn preset-tonal btn-xs"
                                    onclick={() =>
                                        setStatus(
                                            pkg.packageId,
                                            pkg.status === "Visible" ? "Hidden" : "Visible"
                                        )}
                                >
                                    {pkg.status === "Visible" ? "Hide" : "Show"}
                                </button>
                                <button
                                    class="btn preset-tonal-error btn-xs"
                                    onclick={() => remove(pkg)}
                                >
                                    Delete
                                </button>
                            </span>
                        </td>
                    </tr>
                {/each}
            </tbody>
        </table>
    </div>
{/if}
