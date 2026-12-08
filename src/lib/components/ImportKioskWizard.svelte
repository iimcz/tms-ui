<script lang="ts">
    import { getI18n } from "$lib/i18n";

    import { onMount } from "svelte";
    import { api, type FanOutResult, type Kiosk } from "$lib/api";
    import FanOutResults from "./FanOutResults.svelte";

    const i18n = getI18n();

    let {
        deviceIds,
        onclose
    }: {
        deviceIds: string[];
        onclose: () => void;
    } = $props();

    let search = $state("");
    let kiosks = $state<Kiosk[]>([]);
    let kioskId = $state("");
    let loadingCatalogue = $state(true);
    let submitting = $state(false);
    let error = $state("");
    let results = $state<{ deviceId: string; success: boolean; detail: string | null }[] | null>(
        null
    );

    const canSubmit = $derived(Boolean(kioskId) && !submitting);

    async function loadKiosks() {
        error = "";
        try {
            const query = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
            kiosks = await api<Kiosk[]>(`/api/catalogue/kiosks${query}`);
        } catch (e) {
            error = message(e);
        } finally {
            loadingCatalogue = false;
        }
    }

    onMount(loadKiosks);

    async function submit(event: SubmitEvent) {
        event.preventDefault();
        if (!canSubmit) return;
        error = "";
        submitting = true;
        try {
            const fanOut = await api<FanOutResult[]>("/api/kiosks/import", {
                method: "POST",
                body: JSON.stringify({ deviceIds, kioskId })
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
            {i18n.t("pcs.importKioskTitle", { count: deviceIds.length })}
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
                <button type="button" class="btn preset-tonal" onclick={loadKiosks}>
                    {i18n.t("common.search")}
                </button>
            </div>

            <fieldset class="fieldset">
                <legend class="legend">{i18n.t("pcs.kiosk")}</legend>
                {#if loadingCatalogue}
                    <p class="opacity-60">{i18n.t("common.loading")}</p>
                {:else if kiosks.length === 0}
                    <p class="opacity-60">{i18n.t("pcs.noKioskResults")}</p>
                {:else}
                    <div class="flex flex-col gap-1">
                        {#each kiosks as kiosk (kiosk.id)}
                            <label class="flex items-center gap-2">
                                <input
                                    class="radio"
                                    type="radio"
                                    bind:group={kioskId}
                                    value={kiosk.id}
                                />
                                <span>{kiosk.id}</span>
                            </label>
                        {/each}
                    </div>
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
