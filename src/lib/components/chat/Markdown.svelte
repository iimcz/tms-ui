<script lang="ts">
    import { renderMarkdown } from "$lib/chat/markdown";

    let {
        text,
        streaming = false,
        oncitation
    }: { text: string; streaming?: boolean; oncitation?: (sourceId: string) => void } = $props();

    let html = $state("");
    let frame = 0;

    // Renders at most once per animation frame. A long answer gets many small deltas, and
    // each render parses the full text.
    $effect(() => {
        const value = text;
        const isStreaming = streaming;
        cancelAnimationFrame(frame);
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
