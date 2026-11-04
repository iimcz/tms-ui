<script lang="ts">
    import { turns } from "$lib/chat/turns.svelte";
    import type { ChatMessage } from "$lib/chat/types";
    import MessageItem from "./MessageItem.svelte";

    let {
        messages,
        running,
        sessionId,
        onregenerate
    }: {
        messages: ChatMessage[];
        running: boolean;
        sessionId: string | null;
        onregenerate: (message: ChatMessage) => void;
    } = $props();

    let container = $state<HTMLElement>();
    let content = $state<HTMLElement>();
    /** False after the user scrolls up. Automatic scroll then stops (CHAT_PLAN.md §3.4). */
    let followBottom = true;
    let lastUserId: string | undefined;

    let lastScrollTop = 0;

    // Only a scroll up stops the follow. The scroll event comes one frame after a scroll, so
    // content that grew in that frame must not count as a scroll up.
    function onscroll() {
        if (!container) return;
        const distance = container.scrollHeight - container.scrollTop - container.clientHeight;
        if (distance < 48) followBottom = true;
        else if (container.scrollTop < lastScrollTop) followBottom = false;
        lastScrollTop = container.scrollTop;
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
                reconnecting={turns.reconnecting.has(message.conversationId)}
                {sessionId}
                onregenerate={() => onregenerate(message)}
            />
        {/each}
    </div>
</div>
