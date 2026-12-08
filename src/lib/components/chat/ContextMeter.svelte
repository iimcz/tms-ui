<script lang="ts">
    import { getI18n } from "$lib/i18n";

    import { contextLevel } from "$lib/chat/tokens";

    const i18n = getI18n();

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

    const compactNumber = $derived(
        new Intl.NumberFormat(i18n.locale, {
            notation: "compact",
            maximumFractionDigits: 1
        })
    );

    // The draft and estimated values are approximate (CHAT_PLAN.md §2.6).
    const title = $derived(
        draft > 0
            ? i18n.t("chat.contextDraft", { total, context: contextWindow, draft })
            : i18n.t(exact ? "chat.contextExact" : "chat.contextEstimate", {
                  total,
                  context: contextWindow
              })
    );
</script>

<div
    class="flex items-center gap-2 text-xs"
    {title}
    role="meter"
    aria-label={i18n.t("chat.contextUsage")}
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
        {exact && draft === 0 ? "" : "≈"}{compactNumber.format(total)} / {compactNumber.format(
            contextWindow
        )}
    </span>
</div>
