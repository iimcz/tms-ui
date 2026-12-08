<script lang="ts">
    import { getI18n } from "$lib/i18n";

    import { api, type CopyResult, type RemotePc } from "$lib/api";
    import FanOutResults from "./FanOutResults.svelte";

    const i18n = getI18n();

    let {
        selected,
        onclose
    }: {
        selected: RemotePc[];
        onclose: () => void;
    } = $props();

    let sourceId = $state("");
    let submitting = $state(false);
    let error = $state("");
    let results = $state<CopyResult[] | null>(null);
    const rows = $derived(
        results?.map((result) => ({
            deviceId: result.deviceId,
            success: result.success,
            detail:
                result.error ??
                i18n.t("pcs.copyResult", {
                    games: result.gamesImported,
                    kiosks: result.kiosksImported
                })
        }))
    );
    let warnings = $state<string[]>([]);

    const targets = $derived(
        selected.filter((pc) => pc.deviceId !== sourceId).map((pc) => pc.deviceId)
    );
    const canSubmit = $derived(Boolean(sourceId) && targets.length > 0 && !submitting);

    async function submit(event: SubmitEvent) {
        event.preventDefault();
        if (!canSubmit) return;
        error = "";
        submitting = true;
        try {
            const body = await api<{ results: CopyResult[]; warnings: string[] }>(
                `/api/pcs/${encodeURIComponent(sourceId)}/copy`,
                {
                    method: "POST",
                    body: JSON.stringify({ targetDeviceIds: targets })
                }
            );
            warnings = body.warnings;
            results = body.results;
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
        <h2 class="h5">{i18n.t("pcs.copyTitle")}</h2>
        <button type="button" class="btn preset-tonal btn-xs" onclick={onclose}
            >{i18n.t("common.close")}</button
        >
    </header>

    {#if rows}
        <article class="flex flex-col gap-4 p-4">
            <FanOutResults {rows} />
            {#each warnings as warning (warning)}
                <p class="text-sm text-warning-700-300">{warning}</p>
            {/each}
        </article>
        <footer class="flex justify-end p-4">
            <button type="button" class="btn preset-filled-primary-500" onclick={onclose}>
                {i18n.t("common.done")}
            </button>
        </footer>
    {:else}
        <article class="flex flex-col gap-4 p-4">
            <fieldset class="fieldset">
                <legend class="legend">{i18n.t("pcs.copySource")}</legend>
                <div class="flex flex-col gap-1">
                    {#each selected as pc (pc.deviceId)}
                        <label class="flex items-center gap-2">
                            <input
                                class="radio"
                                type="radio"
                                bind:group={sourceId}
                                value={pc.deviceId}
                            />
                            <span>{pc.deviceId}</span>
                        </label>
                    {/each}
                </div>
                <p class="text-sm opacity-60">
                    {i18n.t("pcs.copyHint")}
                </p>
            </fieldset>

            {#if sourceId && targets.length > 0}
                <p class="text-sm opacity-60">
                    {i18n.t("pcs.copyTargets", { targets: targets.join(", ") })}
                </p>
            {/if}

            {#if error}
                <p class="text-sm text-error-500" role="alert">{error}</p>
            {/if}
        </article>
        <footer class="flex justify-end gap-2 p-4">
            <button type="button" class="btn preset-tonal" onclick={onclose}
                >{i18n.t("common.cancel")}</button
            >
            <button type="submit" class="btn preset-filled-primary-500" disabled={!canSubmit}>
                {submitting ? i18n.t("pcs.copying") : i18n.t("common.copy")}
            </button>
        </footer>
    {/if}
</form>
