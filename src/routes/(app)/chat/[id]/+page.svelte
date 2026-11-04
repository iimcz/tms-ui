<script lang="ts">
    import { resolve } from "$app/paths";
    import { page } from "$app/state";
    import { autonomyOption } from "$lib/chat/autonomy";
    import { conversations } from "$lib/chat/conversations.svelte";
    import ResourceChips from "$lib/components/chat/ResourceChips.svelte";

    import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";

    const conversation = $derived(page.params.id ? conversations.get(page.params.id) : undefined);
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

    <div class="flex flex-1 items-center justify-center p-8 text-center opacity-60">
        {#if !conversations.ready}
            Loading…
        {:else if !conversation}
            This conversation does not exist in this browser. It was deleted, or it was created in a
            different browser.
        {:else}
            <!-- Phase 3 adds the message list and the composer (CHAT_PLAN.md §3.4). -->
            No messages yet.
        {/if}
    </div>
</div>
