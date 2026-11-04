<script lang="ts">
    import { conversations } from "$lib/chat/conversations.svelte";
    import { chatUi } from "$lib/chat/ui.svelte";
    import NewConversationDialog from "$lib/components/chat/NewConversationDialog.svelte";

    // The conversation list is in the main sidebar, in src/routes/(app)/+layout.svelte.
    let { children } = $props();
</script>

<div class="h-full min-h-0">
    {#if conversations.error}
        <div
            class="rounded border border-error-400 bg-error-300-700 px-4 py-2 text-sm text-error-50"
            role="alert"
        >
            {conversations.error}
        </div>
    {:else}
        {@render children()}
    {/if}
</div>

<NewConversationDialog open={chatUi.newDialogOpen} onclose={() => (chatUi.newDialogOpen = false)} />
