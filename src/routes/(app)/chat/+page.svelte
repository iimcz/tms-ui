<script lang="ts">
    import { getI18n } from "$lib/i18n";

    import { chatUi } from "$lib/chat/ui.svelte";

    import BotIcon from "@lucide/svelte/icons/bot";

    const i18n = getI18n();
</script>

<svelte:head>
    <title>{i18n.t("chat.title")}</title>
</svelte:head>

<div
    class="flex h-full flex-col items-center justify-center gap-4 rounded-lg border border-surface-200-800 bg-surface-100-900 p-8 text-center"
>
    <BotIcon class="size-12 opacity-60" />
    <div>
        <h1 class="text-xl font-bold">{i18n.t("nav.assistant")}</h1>
        <p class="opacity-60">{i18n.t("chat.empty")}</p>
    </div>
    <button class="btn preset-filled-primary-500" onclick={() => (chatUi.newDialogOpen = true)}>
        {i18n.t("chat.newConversation")}
    </button>
</div>
