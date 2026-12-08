<script lang="ts">
    import { untrack } from "svelte";
    import { renderMarkdown } from "$lib/chat/markdown";
    import { getI18n } from "$lib/i18n";

    const i18n = getI18n();

    let {
        text,
        streaming = false,
        oncitation
    }: { text: string; streaming?: boolean; oncitation?: (sourceId: string) => void } = $props();

    let html = $state("");
    let frame = 0;

    // While the answer streams, renders at most once per animation frame: a long answer gets
    // many small deltas, and each render parses the full text. Otherwise renders at once. A
    // hidden tab runs no animation frames, and a finished answer must still show.
    $effect(() => {
        const value = text;
        const isStreaming = streaming;
        // The renderer localizes image link labels, including on the animation-frame path.
        void i18n.locale;
        cancelAnimationFrame(frame);
        if (!isStreaming || !untrack(() => html)) {
            html = renderMarkdown(value, isStreaming);
            return;
        }
        frame = requestAnimationFrame(() => (html = renderMarkdown(value, isStreaming)));
        return () => cancelAnimationFrame(frame);
    });

    function onclick(event: MouseEvent) {
        const target = (event.target as HTMLElement).closest<HTMLElement>("[data-source]");
        if (target?.dataset.source) oncitation?.(target.dataset.source);
    }
</script>

<!-- The HTML is sanitized with DOMPurify in renderMarkdown. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div
    class="markdown prose prose-sm max-w-none dark:prose-invert prose-a:text-primary-500 prose-code:before:content-none prose-code:after:content-none"
    {onclick}
>
    <!-- eslint-disable-next-line svelte/no-at-html-tags -->
    {@html html}
</div>
