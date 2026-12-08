<script lang="ts">
    import { getI18n } from "$lib/i18n";

    import type { ToolStep } from "$lib/chat/types";

    import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
    import LoaderIcon from "@lucide/svelte/icons/loader-circle";
    import WrenchIcon from "@lucide/svelte/icons/wrench";
    import TriangleAlertIcon from "@lucide/svelte/icons/triangle-alert";

    const i18n = getI18n();

    let { step, active }: { step: ToolStep; active: boolean } = $props();

    let open = $state(false);
    let now = $state(Date.now());

    /** The tool still runs: the turn is live and no result came yet. */
    const running = $derived(active && step.result === undefined);

    $effect(() => {
        if (!running) return;
        const timer = setInterval(() => (now = Date.now()), 1000);
        return () => clearInterval(timer);
    });

    const elapsed = $derived.by(() => {
        const end = step.endedAt ? Date.parse(step.endedAt) : running ? now : null;
        if (end === null) return "";
        const seconds = Math.max(0, Math.round((end - Date.parse(step.startedAt)) / 1000));
        return seconds < 60
            ? i18n.t("tools.elapsedSeconds", { seconds })
            : i18n.t("tools.elapsedMinutes", {
                  minutes: Math.floor(seconds / 60),
                  seconds: seconds % 60
              });
    });

    /** Human-readable tool name: "search_resources" → "search resources". */
    const label = $derived(step.name.replace(/_/g, " "));

    function pretty(text: string | undefined): string {
        if (!text) return "";
        try {
            return JSON.stringify(JSON.parse(text), null, 2);
        } catch {
            return text;
        }
    }
</script>

<div class="my-2 rounded-base border border-surface-200-800 text-sm">
    <button
        type="button"
        class="flex w-full items-center gap-2 px-3 py-2 text-left hover:preset-tonal"
        aria-expanded={open}
        onclick={() => (open = !open)}
    >
        <ChevronRightIcon class="size-4 shrink-0 transition-transform {open ? 'rotate-90' : ''}" />
        {#if running}
            <LoaderIcon class="size-4 shrink-0 animate-spin" />
        {:else if step.isError}
            <TriangleAlertIcon class="size-4 shrink-0 text-warning-500" />
        {:else}
            <WrenchIcon class="size-4 shrink-0 opacity-70" />
        {/if}
        <span class="min-w-0 flex-1 truncate">
            {running
                ? i18n.t("tools.running")
                : step.isError
                  ? i18n.t("tools.problem")
                  : step.result
                    ? i18n.t("tools.used")
                    : i18n.t("tools.stopped")}
            <span class="font-medium">{label}</span>
            {#if running && step.progress}
                <span class="opacity-60"> — {step.progress.message}</span>
            {/if}
        </span>
        <span class="shrink-0 text-xs opacity-60">{elapsed}</span>
    </button>
    {#if running && step.progress?.percent !== undefined}
        <div class="mx-3 mb-2 h-1 overflow-hidden rounded-full bg-surface-200-800">
            <div
                class="h-full bg-primary-500 transition-[width]"
                style:width="{step.progress.percent}%"
            ></div>
        </div>
    {/if}
    {#if open}
        <div class="flex flex-col gap-2 border-t border-surface-200-800 p-3">
            <div>
                <h4 class="mb-1 text-xs font-semibold uppercase opacity-60">
                    {i18n.t("tools.arguments")}
                </h4>
                <pre
                    class="max-h-48 overflow-auto rounded-base bg-surface-50-950 p-2 text-xs whitespace-pre-wrap">{pretty(
                        step.arguments
                    )}</pre>
            </div>
            {#if step.result !== undefined}
                <div>
                    <h4 class="mb-1 text-xs font-semibold uppercase opacity-60">
                        {i18n.t("common.result")}
                    </h4>
                    <pre
                        class="max-h-64 overflow-auto rounded-base bg-surface-50-950 p-2 text-xs whitespace-pre-wrap">{pretty(
                            step.result
                        )}</pre>
                </div>
            {/if}
        </div>
    {/if}
</div>
