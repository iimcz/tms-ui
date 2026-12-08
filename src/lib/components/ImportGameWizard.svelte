<script lang="ts">
    import { getI18n, translateKnown } from "$lib/i18n";

    import { onMount } from "svelte";
    import { api, type FanOutResult, type GamePackage } from "$lib/api";
    import FanOutResults from "./FanOutResults.svelte";

    const i18n = getI18n();

    let {
        deviceIds,
        onclose
    }: {
        deviceIds: string[];
        onclose: () => void;
    } = $props();

    // Mirrors tms_backend.Auth.AppRoles, ordered low → high licensing tier.
    const ROLES = ["Guest", "Researcher", "Administrator"];

    let search = $state("");
    let games = $state<GamePackage[]>([]);
    let gameId = $state("");
    let roles = $state<string[]>([]);
    let loadingCatalogue = $state(true);
    let submitting = $state(false);
    let error = $state("");
    let results = $state<{ deviceId: string; success: boolean; detail: string | null }[] | null>(
        null
    );

    // Non-blocking by design: a lower tier without the tier above it is usually an oversight,
    // but licensing a package to only a lower tier is a valid choice.
    const tierWarning = $derived.by(() => {
        if (roles.includes("Guest") && !roles.includes("Researcher")) {
            return i18n.t("pcs.guestRoleWarning");
        }
        if (roles.includes("Researcher") && !roles.includes("Administrator")) {
            return i18n.t("pcs.researcherRoleWarning");
        }
        return "";
    });

    const canSubmit = $derived(Boolean(gameId) && roles.length > 0 && !submitting);

    async function loadGames() {
        error = "";
        try {
            const query = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
            games = await api<GamePackage[]>(`/api/catalogue/games${query}`);
        } catch (e) {
            error = message(e);
        } finally {
            loadingCatalogue = false;
        }
    }

    onMount(loadGames);

    async function submit(event: SubmitEvent) {
        event.preventDefault();
        if (!canSubmit) return;
        error = "";
        submitting = true;
        try {
            const fanOut = await api<FanOutResult[]>("/api/games/import", {
                method: "POST",
                body: JSON.stringify({ deviceIds, gameId, allowedRoles: roles })
            });
            results = fanOut.map((result) => ({
                deviceId: result.deviceId,
                success: result.success,
                detail: result.error
            }));
        } catch (e) {
            error = message(e);
        } finally {
            submitting = false;
        }
    }

    function message(e: unknown): string {
        return e instanceof Error ? e.message : String(e);
    }
</script>

<form
    class="mb-6 divide-y divide-surface-200-800 card preset-filled-surface-100-900"
    onsubmit={submit}
>
    <header class="flex items-center justify-between gap-4 p-4">
        <h2 class="h5">
            {i18n.t("pcs.importGameTitle", { count: deviceIds.length })}
        </h2>
        <button type="button" class="btn preset-tonal btn-xs" onclick={onclose}
            >{i18n.t("common.close")}</button
        >
    </header>

    {#if results}
        <article class="p-4">
            <FanOutResults rows={results} />
        </article>
        <footer class="flex justify-end p-4">
            <button type="button" class="btn preset-filled-primary-500" onclick={onclose}>
                {i18n.t("common.done")}
            </button>
        </footer>
    {:else}
        <article class="flex flex-col gap-4 p-4">
            <div class="flex items-end gap-2">
                <label class="label flex-1">
                    <span class="label-text">{i18n.t("pcs.searchCatalogue")}</span>
                    <input
                        class="input"
                        type="search"
                        bind:value={search}
                        placeholder={i18n.t("pcs.searchOptional")}
                    />
                </label>
                <button type="button" class="btn preset-tonal" onclick={loadGames}
                    >{i18n.t("common.search")}</button
                >
            </div>

            <fieldset class="fieldset">
                <legend class="legend">{i18n.t("pcs.game")}</legend>
                {#if loadingCatalogue}
                    <p class="opacity-60">{i18n.t("common.loading")}</p>
                {:else if games.length === 0}
                    <p class="opacity-60">{i18n.t("pcs.noGameResults")}</p>
                {:else}
                    <div class="flex flex-col gap-1">
                        {#each games as game (game.id)}
                            <label class="flex items-center gap-2">
                                <input
                                    class="radio"
                                    type="radio"
                                    bind:group={gameId}
                                    value={game.id}
                                />
                                <span>{game.name}</span>
                                <span class="text-sm opacity-60">{game.id}</span>
                            </label>
                        {/each}
                    </div>
                {/if}
            </fieldset>

            <fieldset class="fieldset">
                <legend class="legend">{i18n.t("pcs.licensingRoles")}</legend>
                <div class="flex flex-wrap gap-x-6 gap-y-2">
                    {#each ROLES as role (role)}
                        <label class="flex items-center gap-2">
                            <input
                                class="checkbox"
                                type="checkbox"
                                bind:group={roles}
                                value={role}
                            />
                            <span>{translateKnown(i18n, `roles.${role}`, role)}</span>
                        </label>
                    {/each}
                </div>
                <p class="text-sm opacity-60">{i18n.t("users.roleRequired")}</p>
                {#if tierWarning}
                    <p class="text-sm text-warning-700-300">{tierWarning}</p>
                {/if}
            </fieldset>

            {#if error}
                <p class="text-sm text-error-500" role="alert">{error}</p>
            {/if}
        </article>
        <footer class="flex justify-end gap-2 p-4">
            <button type="button" class="btn preset-tonal" onclick={onclose}
                >{i18n.t("common.cancel")}</button
            >
            <button type="submit" class="btn preset-filled-primary-500" disabled={!canSubmit}>
                {submitting ? i18n.t("pcs.importing") : i18n.t("pcs.import")}
            </button>
        </footer>
    {/if}
</form>
