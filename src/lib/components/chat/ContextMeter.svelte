<script lang="ts">
    import { contextLevel } from "$lib/chat/tokens";

    let {
        used,
        draft,
        contextWindow,
        exact
    }: { used: number; draft: number; contextWindow: number; exact: boolean } = $props();

    const total = $derived(used + draft);
    const level = $derived(contextLevel(total, contextWindow));
    const usedPercent = $derived(Math.min(100, (used / contextWindow) * 100));
    const draftPercent = $derived(Math.min(100 - usedPercent, (draft / contextWindow) * 100));

    const colors = {
        ok: "bg-primary-500",
        warning: "bg-warning-500",
        error: "bg-error-500",
        full: "bg-error-500"
    };

    const format = (value: number) => value.toLocaleString();
    const compact = (value: number) =>
        value >= 1000 ? `${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}k` : String(value);

    // The draft and estimated values are approximate (CHAT_PLAN.md §2.6).
    const title = $derived(
        `${exact && draft === 0 ? "" : "About "}${format(total)} of ${format(contextWindow)} tokens` +
            (draft > 0 ? ` (${format(draft)} in your draft)` : "")
    );
</script>

<div
    class="flex items-center gap-2 text-xs"
    {title}
    role="meter"
    aria-label="Context usage"
    aria-valuemin={0}
    aria-valuemax={contextWindow}
    aria-valuenow={Math.min(total, contextWindow)}
    aria-valuetext={title}
>
    <div class="flex h-1.5 w-24 overflow-hidden rounded-full bg-surface-300-700">
        <div class="h-full {colors[level]}" style:width="{usedPercent}%"></div>
        <div class="h-full {colors[level]} opacity-40" style:width="{draftPercent}%"></div>
    </div>
    <span class="tabular-nums opacity-70">
        {exact && draft === 0 ? "" : "≈"}{compact(total)} / {compact(contextWindow)}
    </span>
</div>
