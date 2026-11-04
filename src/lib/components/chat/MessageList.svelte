<script lang="ts">
    import type { ChatMessage } from "$lib/chat/types";
    import MessageItem from "./MessageItem.svelte";

    let {
        messages,
        running,
        onregenerate
    }: {
        messages: ChatMessage[];
        running: boolean;
        onregenerate: (message: ChatMessage) => void;
    } = $props();

    let container = $state<HTMLElement>();
    let content = $state<HTMLElement>();
    /** False after the user scrolls up. Automatic scroll then stops (CHAT_PLAN.md §3.4). */
    let followBottom = true;
    let lastUserId: string | undefined;

    function onscroll() {
        if (!container) return;
        const distance = container.scrollHeight - container.scrollTop - container.clientHeight;
        followBottom = distance < 48;
    }

    function scrollToBottom() {
        if (followBottom) container?.scrollTo({ top: container.scrollHeight });
    }

    // A new question from the user follows the answer again, also after a scroll up.
    $effect(() => {
        const userId = messages.findLast((message) => message.role === "user")?.id;
        if (userId === lastUserId) return;
        lastUserId = userId;
        followBottom = true;
        scrollToBottom();
    });

    // Markdown renders one animation frame after a change, so watch the size of the
    // content, not the messages.
    $effect(() => {
        if (!content) return;
        const observer = new ResizeObserver(scrollToBottom);
        observer.observe(content);
        return () => observer.disconnect();
    });

    const lastAssistantIndex = $derived(messages.findLastIndex((m) => m.role === "assistant"));
</script>

<div class="min-h-0 flex-1 overflow-y-auto px-4 py-4" bind:this={container} {onscroll}>
    <div class="mx-auto flex max-w-3xl flex-col gap-6" bind:this={content}>
        {#each messages as message, index (message.id)}
            <MessageItem
                {message}
                isLast={index === lastAssistantIndex}
                canRegenerate={!running && index === lastAssistantIndex}
                onregenerate={() => onregenerate(message)}
            />
        {/each}
    </div>
</div>
