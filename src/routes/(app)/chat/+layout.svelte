<script lang="ts">
    import { page } from "$app/state";
    import { auth } from "$lib/auth.svelte";
    import { conversations } from "$lib/chat/conversations.svelte";
    import { chatUi } from "$lib/chat/ui.svelte";
    import ConversationList from "$lib/components/chat/ConversationList.svelte";
    import NewConversationDialog from "$lib/components/chat/NewConversationDialog.svelte";

    let { children } = $props();

    // Opens the store on first visit. It stays open until logout or a user change.
    $effect(() => {
        if (auth.userId) conversations.open(auth.userId);
        else conversations.close();
    });

    // On small screens show either the list or the open conversation.
    const hasConversation = $derived(Boolean(page.params.id));
</script>

<div class="grid h-[calc(100dvh-12rem)] min-h-[28rem] grid-cols-1 gap-6 lg:grid-cols-[16rem_1fr]">
    <aside class="min-h-0 {hasConversation ? 'hidden lg:block' : ''}">
        <ConversationList onnew={() => (chatUi.newDialogOpen = true)} />
    </aside>
    <section class="min-h-0 min-w-0 {hasConversation ? '' : 'hidden lg:block'}">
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
    </section>
</div>

<NewConversationDialog open={chatUi.newDialogOpen} onclose={() => (chatUi.newDialogOpen = false)} />
