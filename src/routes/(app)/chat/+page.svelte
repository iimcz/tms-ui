<script lang="ts">
    import { chatUi } from "$lib/chat/ui.svelte";

    import BotIcon from "@lucide/svelte/icons/bot";
</script>

<svelte:head>
    <title>Assistant — TMS</title>
</svelte:head>

<div
    class="flex h-full flex-col items-center justify-center gap-4 rounded-lg border border-surface-200-800 bg-surface-100-900 p-8 text-center"
>
    <BotIcon class="size-12 opacity-60" />
    <div>
        <h1 class="text-xl font-bold">Assistant</h1>
        <p class="opacity-60">Open a conversation or start a new one.</p>
    </div>
    <button class="btn preset-filled-primary-500" onclick={() => (chatUi.newDialogOpen = true)}>
        New conversation
    </button>
</div>
