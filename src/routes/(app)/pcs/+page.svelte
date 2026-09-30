<script lang="ts">
    import { onMount } from "svelte";
    import {
        api,
        type PackageState,
        type PcGame,
        type PcHealth,
        type PcKiosk,
        type RemotePc
    } from "$lib/api";
    import CopyWizard from "$lib/components/CopyWizard.svelte";
    import ImportGameWizard from "$lib/components/ImportGameWizard.svelte";
    import ImportKioskWizard from "$lib/components/ImportKioskWizard.svelte";

    let pcs = $state<RemotePc[]>([]);
    let health = $state<Record<string, PcHealth>>({});
    let loading = $state(true);
    let error = $state("");

    // Client-side filtering; only a handful of PCs exist, so no server-side paging.
    let search = $state("");

    // Row multi-selection drives the bulk action bar.
    let selectedIds = $state<string[]>([]);
    let action = $state<null | "import-game" | "import-kiosk" | "copy">(null);

    // Drill-in: one expanded row at a time, showing live state from the machine.
    let expandedId = $state<string | null>(null);
    let pcGames = $state<PcGame[]>([]);
    let pcKiosks = $state<PcKiosk[]>([]);
    let detailLoading = $state(false);
    let detailError = $state("");

    const filtered = $derived.by(() => {
        const needle = search.trim().toLowerCase();
        return pcs.filter((pc) =>
            `${pc.deviceId} ${pc.registeredIp}`.toLowerCase().includes(needle)
        );
    });

    const selected = $derived(
        selectedIds
            .map((id) => pcs.find((pc) => pc.deviceId === id))
            .filter((pc): pc is RemotePc => pc !== undefined)
    );

    const allFilteredSelected = $derived(
        filtered.length > 0 && filtered.every((pc) => selectedIds.includes(pc.deviceId))
    );

    async function refresh() {
        error = "";
        try {
            const [list, healthList] = await Promise.all([
                api<RemotePc[]>("/api/pcs"),
                api<PcHealth[]>("/api/pcs/health")
            ]);
            pcs = list;
            health = Object.fromEntries(healthList.map((entry) => [entry.deviceId, entry]));
            selectedIds = selectedIds.filter((id) => list.some((pc) => pc.deviceId === id));
            if (expandedId && !list.some((pc) => pc.deviceId === expandedId)) {
                expandedId = null;
            }
        } catch (e) {
            error = message(e);
        } finally {
            loading = false;
        }
    }

    onMount(refresh);

    function toggleSelectAll() {
        selectedIds = allFilteredSelected ? [] : filtered.map((pc) => pc.deviceId);
    }

    function openAction(next: "import-game" | "import-kiosk" | "copy") {
        action = next;
    }

    function closeAction() {
        action = null;
    }

    async function removeSelected() {
        const names = selected.map((pc) => pc.deviceId).join(", ");
        if (
            !confirm(`Remove the registration of "${names}"? The machine will have to re-register.`)
        )
            return;
        error = "";
        try {
            for (const id of selectedIds) {
                await api(`/api/pcs/${encodeURIComponent(id)}`, { method: "DELETE" });
            }
            selectedIds = [];
            await refresh();
        } catch (e) {
            error = message(e);
        }
    }

    function toggleExpand(pc: RemotePc) {
        expandedId = expandedId === pc.deviceId ? null : pc.deviceId;
        if (expandedId) loadDetail(expandedId);
    }

    async function loadDetail(deviceId: string) {
        detailLoading = true;
        detailError = "";
        pcGames = [];
        pcKiosks = [];
        try {
            [pcGames, pcKiosks] = await Promise.all([
                api<PcGame[]>(`/api/pcs/${encodeURIComponent(deviceId)}/games`),
                api<PcKiosk[]>(`/api/pcs/${encodeURIComponent(deviceId)}/kiosks`)
            ]);
        } catch (e) {
            detailError = message(e);
        } finally {
            detailLoading = false;
        }
    }

    async function deleteGame(deviceId: string, game: PcGame) {
        if (!game.id) return;
        if (!confirm(`Delete "${game.name ?? game.id}" from "${deviceId}"?`)) return;
        detailError = "";
        try {
            await api("/api/games/delete", {
                method: "POST",
                body: JSON.stringify({ deviceIds: [deviceId], gameId: game.id })
            });
            await loadDetail(deviceId);
        } catch (e) {
            detailError = message(e);
        }
    }

    async function deleteKiosk(deviceId: string, kiosk: PcKiosk) {
        if (!confirm(`Delete kiosk "${kiosk.id}" from "${deviceId}"?`)) return;
        detailError = "";
        try {
            await api("/api/kiosks/delete", {
                method: "POST",
                body: JSON.stringify({ deviceIds: [deviceId], kioskId: kiosk.id })
            });
            await loadDetail(deviceId);
        } catch (e) {
            detailError = message(e);
        }
    }

    function stateBadge(state: PackageState): string {
        switch (state.kind) {
            case "Downloading":
                return "preset-tonal-warning";
            case "WaitingForDependencies":
                return "preset-tonal-secondary";
            case "Ready":
                return "preset-tonal-success";
            default:
                return "preset-tonal-error";
        }
    }

    function stateText(state: PackageState): string {
        return state.kind === "Downloading" && state.progressPercent !== null
            ? `Downloading ${state.progressPercent}%`
            : state.kind;
    }

    function formatDate(value: string): string {
        return new Date(value).toLocaleString();
    }

    function message(e: unknown): string {
        return e instanceof Error ? e.message : String(e);
    }
</script>

<svelte:head>
    <title>Remote PCs — TMS Admin</title>
</svelte:head>

<div class="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
    <h1 class="text-2xl font-bold">Remote PCs</h1>
    <div class="flex items-center gap-2">
        <input
            class="input"
            type="search"
            placeholder="Filter by device ID or IP"
            bind:value={search}
        />
        <button class="btn preset-tonal" onclick={refresh}>Refresh</button>
    </div>
</div>

{#if error}
    <div
        class="mb-6 rounded border border-error-400 bg-error-300-700 px-4 py-2 text-sm text-error-50"
        role="alert"
    >
        {error}
    </div>
{/if}

{#if selected.length > 0}
    <div class="mb-6 flex flex-wrap items-center gap-2 card preset-filled-surface-100-900 p-4">
        <span class="font-medium">{selected.length} selected</span>
        <button class="btn preset-tonal btn-sm" onclick={() => openAction("import-game")}>
            Import game…
        </button>
        <button class="btn preset-tonal btn-sm" onclick={() => openAction("import-kiosk")}>
            Import kiosk…
        </button>
        <button
            class="btn preset-tonal btn-sm"
            disabled={selected.length < 2}
            onclick={() => openAction("copy")}
        >
            Copy from PC…
        </button>
        <button class="btn preset-tonal-error btn-sm" onclick={removeSelected}>Remove</button>
    </div>
{/if}

{#if action === "import-game"}
    <ImportGameWizard deviceIds={selectedIds} onclose={closeAction} />
{:else if action === "import-kiosk"}
    <ImportKioskWizard deviceIds={selectedIds} onclose={closeAction} />
{:else if action === "copy"}
    <CopyWizard {selected} onclose={closeAction} />
{/if}

{#if loading}
    <p class="py-16 text-center opacity-60">Loading…</p>
{:else if pcs.length === 0}
    <div
        class="flex h-64 flex-col items-center justify-center gap-2 rounded-lg border border-surface-200-800 bg-surface-100-900 text-lg opacity-60"
    >
        <span>No remote PCs registered yet.</span>
        <span class="text-sm">
            Machines register themselves via POST /api/pcs/register with the shared secret.
        </span>
    </div>
{:else}
    <div class="table-wrap card preset-filled-surface-100-900">
        <table class="table table-zebra">
            <thead>
                <tr>
                    <th class="w-8">
                        <input
                            class="checkbox"
                            type="checkbox"
                            checked={allFilteredSelected}
                            onchange={toggleSelectAll}
                        />
                    </th>
                    <th>Device</th>
                    <th>IP</th>
                    <th>Registered</th>
                    <th>Status</th>
                    <th class="text-right!">Actions</th>
                </tr>
            </thead>
            <tbody class="[&>tr]:hover:preset-tonal-primary">
                {#each filtered as pc (pc.id)}
                    {@const pcHealth = health[pc.deviceId]}
                    <tr>
                        <td>
                            <input
                                class="checkbox"
                                type="checkbox"
                                bind:group={selectedIds}
                                value={pc.deviceId}
                            />
                        </td>
                        <td>{pc.deviceId}</td>
                        <td>{pc.registeredIp}</td>
                        <td>{formatDate(pc.registeredAt)}</td>
                        <td>
                            {#if pcHealth?.online}
                                <span class="badge preset-tonal-success">
                                    Online{pcHealth.latencyMs !== null
                                        ? ` (${pcHealth.latencyMs} ms)`
                                        : ""}
                                </span>
                            {:else if pcHealth}
                                <span class="badge preset-tonal-error">Offline</span>
                            {:else}
                                <span class="badge preset-tonal-secondary">Unknown</span>
                            {/if}
                        </td>
                        <td class="text-right">
                            <button
                                class="btn preset-tonal btn-xs"
                                onclick={() => toggleExpand(pc)}
                            >
                                {expandedId === pc.deviceId ? "Hide details" : "Details"}
                            </button>
                        </td>
                    </tr>
                    {#if expandedId === pc.deviceId}
                        <tr>
                            <td colspan="6" class="bg-surface-50-950/50">
                                {#if detailLoading}
                                    <p class="py-4 text-center opacity-60">Loading state…</p>
                                {:else if detailError}
                                    <p class="py-4 text-center text-error-500">{detailError}</p>
                                {:else}
                                    <div class="grid grid-cols-1 gap-4 p-2 lg:grid-cols-2">
                                        <div>
                                            <h3 class="mb-2 h6">Games</h3>
                                            {#if pcGames.length === 0}
                                                <p class="text-sm opacity-60">
                                                    No games on this PC.
                                                </p>
                                            {:else}
                                                <div class="table-wrap">
                                                    <table class="table">
                                                        <thead>
                                                            <tr>
                                                                <th>Name</th>
                                                                <th>State</th>
                                                                <th class="text-right!"></th>
                                                            </tr>
                                                        </thead>
                                                        <tbody>
                                                            {#each pcGames as game (game.gameJson)}
                                                                <tr>
                                                                    <td
                                                                        >{game.name ??
                                                                            game.id ??
                                                                            "—"}</td
                                                                    >
                                                                    <td>
                                                                        <span
                                                                            class="badge {stateBadge(
                                                                                game.state
                                                                            )}"
                                                                        >
                                                                            {stateText(game.state)}
                                                                        </span>
                                                                    </td>
                                                                    <td class="text-right">
                                                                        <button
                                                                            class="btn preset-tonal-error btn-xs"
                                                                            onclick={() =>
                                                                                deleteGame(
                                                                                    pc.deviceId,
                                                                                    game
                                                                                )}
                                                                        >
                                                                            Delete
                                                                        </button>
                                                                    </td>
                                                                </tr>
                                                            {/each}
                                                        </tbody>
                                                    </table>
                                                </div>
                                            {/if}
                                        </div>
                                        <div>
                                            <h3 class="mb-2 h6">Kiosks</h3>
                                            {#if pcKiosks.length === 0}
                                                <p class="text-sm opacity-60">
                                                    No kiosks on this PC.
                                                </p>
                                            {:else}
                                                <div class="table-wrap">
                                                    <table class="table">
                                                        <thead>
                                                            <tr>
                                                                <th>Kiosk</th>
                                                                <th>State</th>
                                                                <th class="text-right!"></th>
                                                            </tr>
                                                        </thead>
                                                        <tbody>
                                                            {#each pcKiosks as kiosk (kiosk.id)}
                                                                <tr>
                                                                    <td>{kiosk.id}</td>
                                                                    <td>
                                                                        <span
                                                                            class="badge {stateBadge(
                                                                                kiosk.state
                                                                            )}"
                                                                        >
                                                                            {stateText(kiosk.state)}
                                                                        </span>
                                                                    </td>
                                                                    <td class="text-right">
                                                                        <button
                                                                            class="btn preset-tonal-error btn-xs"
                                                                            onclick={() =>
                                                                                deleteKiosk(
                                                                                    pc.deviceId,
                                                                                    kiosk
                                                                                )}
                                                                        >
                                                                            Delete
                                                                        </button>
                                                                    </td>
                                                                </tr>
                                                            {/each}
                                                        </tbody>
                                                    </table>
                                                </div>
                                            {/if}
                                        </div>
                                    </div>
                                {/if}
                            </td>
                        </tr>
                    {/if}
                {/each}
            </tbody>
        </table>
    </div>
{/if}
