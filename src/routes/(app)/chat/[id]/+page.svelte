<script lang="ts">
    import { resolve } from "$app/paths";
    import { page } from "$app/state";
    import { autonomyOption } from "$lib/chat/autonomy";
    import { conversations } from "$lib/chat/conversations.svelte";
    import { loadMessages } from "$lib/chat/messages";
    import { turns } from "$lib/chat/turns.svelte";
    import type { ChatMessage } from "$lib/chat/types";
    import Composer from "$lib/components/chat/Composer.svelte";
    import MessageList from "$lib/components/chat/MessageList.svelte";
    import ResourceChips from "$lib/components/chat/ResourceChips.svelte";

    import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";

    const conversation = $derived(page.params.id ? conversations.get(page.params.id) : undefined);
    const conversationId = $derived(conversation?.id ?? null);

    let stored = $state.raw<ChatMessage[]>([]);
    let loaded = $state(false);
    let error = $state("");

    // Loads the messages, and loads them again after each change in this tab or another tab.
    $effect(() => {
        const id = conversationId;
        if (!id) return;
        let current = true;
        loaded = false;
        stored = [];
        const load = async () => {
            const messages = await loadMessages(conversations.db, id);
            if (current) {
                stored = messages;
                loaded = true;
            }
        };
        load();
        const unsubscribe = conversations.onMessagesChanged((changed) => {
            if (changed === id) load();
        });
        return () => {
            current = false;
            unsubscribe();
        };
    });

    /** The stored messages, with the live copy of a running turn in place of its stored copy. */
    const messages = $derived.by(() => {
        const live = conversationId ? turns.live.get(conversationId) : undefined;
        if (!live) return stored;
        return stored.some((message) => message.id === live.id)
            ? stored.map((message) => (message.id === live.id ? live : message))
            : [...stored, live];
    });

    const running = $derived(conversationId ? turns.isRunning(conversationId) : false);

    async function run(action: () => Promise<void>) {
        error = "";
        try {
            await action();
        } catch (e) {
            error = e instanceof Error ? e.message : String(e);
        }
    }
</script>

<svelte:head>
    <title>{conversation?.title ?? "Assistant"} — TMS</title>
</svelte:head>

<div class="flex h-full flex-col rounded-lg border border-surface-200-800 bg-surface-100-900">
    <header class="flex flex-col gap-2 border-b border-surface-200-800 p-4">
        <div class="flex items-center gap-2">
            <a
                class="btn-icon hover:preset-tonal lg:hidden"
                href={resolve("/chat")}
                aria-label="Back"
            >
                <ArrowLeftIcon class="size-5" />
            </a>
            <h1 class="min-w-0 flex-1 truncate text-lg font-bold">
                {conversation?.title ??
                    (conversations.ready ? "Conversation not found" : "Loading…")}
            </h1>
            {#if conversation}
                {@const level = autonomyOption(conversation.autonomyLevel)}
                <!-- Phase 7 makes the level changeable here (CHAT_PLAN.md §2.10). -->
                <span class="badge preset-tonal-primary" title={level.description}>
                    {level.name}
                </span>
            {/if}
        </div>
        {#if conversation}
            <ResourceChips
                resources={conversation.resources}
                pinned={conversation.pinnedResources}
            />
        {/if}
    </header>

    {#if !conversation || !loaded}
        <div class="flex flex-1 items-center justify-center p-8 text-center opacity-60">
            {#if conversations.ready && !conversation}
                This conversation does not exist in this browser. It was deleted, or it was created
                in a different browser.
            {:else}
                Loading…
            {/if}
        </div>
    {:else}
        {#if messages.length === 0}
            <div class="flex flex-1 items-center justify-center p-8 text-center opacity-60">
                Ask a question about the selected resources.
            </div>
        {:else}
            <MessageList
                {messages}
                {running}
                onregenerate={(message) =>
                    message.role === "assistant" && run(() => turns.regenerate(message))}
            />
        {/if}
        {#if error}
            <p class="px-4 text-sm text-error-500" role="alert">{error}</p>
        {/if}
        <Composer
            {running}
            onsend={(text) => run(() => turns.send(conversation.id, text))}
            onstop={() => run(() => turns.stop(conversation.id))}
        />
    {/if}
</div>
