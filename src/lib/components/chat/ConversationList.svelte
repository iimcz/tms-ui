<script lang="ts">
    import { getI18n } from "$lib/i18n";

    import { goto } from "$app/navigation";
    import { resolve } from "$app/paths";
    import { page } from "$app/state";
    import { Dialog, Menu, Portal } from "@skeletonlabs/skeleton-svelte";
    import { conversations, TITLE_MAX_LENGTH } from "$lib/chat/conversations.svelte";
    import { turns } from "$lib/chat/turns.svelte";
    import type { Conversation } from "$lib/chat/types";

    import PlusIcon from "@lucide/svelte/icons/plus";
    import EllipsisIcon from "@lucide/svelte/icons/ellipsis";
    import LoaderIcon from "@lucide/svelte/icons/loader-circle";

    const i18n = getI18n();

    let { onnew }: { onnew: () => void } = $props();

    let search = $state("");
    let renamingId = $state<string | null>(null);
    let renameValue = $state("");
    let error = $state("");
    let toDelete = $state<Conversation | null>(null);
    let deleteUploads = $state(false);
    let deleting = $state(false);
    let deleteError = $state("");

    const activeId = $derived(page.params.id ?? null);

    const filtered = $derived.by(() => {
        const needle = search.trim().toLowerCase();
        return conversations.sorted.filter((conversation) =>
            conversation.title.toLowerCase().includes(needle)
        );
    });

    const groups = $derived.by(() => {
        const result: { label: ReturnType<typeof groupLabel>; items: Conversation[] }[] = [];
        for (const conversation of filtered) {
            const label = groupLabel(conversation.updatedAt);
            const group = result.find((item) => item.label === label);
            if (group) group.items.push(conversation);
            else result.push({ label, items: [conversation] });
        }
        return result;
    });

    function groupLabel(value: string) {
        const now = new Date();
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        const day = 24 * 60 * 60 * 1000;
        const time = new Date(value).getTime();
        if (time >= startOfToday) return "today";
        if (time >= startOfToday - day) return "yesterday";
        if (time >= startOfToday - 6 * day) return "lastWeek";
        return "older";
    }

    function formatTime(value: string): string {
        const date = new Date(value);
        return groupLabel(value) === "today"
            ? date.toLocaleTimeString(i18n.locale, { hour: "2-digit", minute: "2-digit" })
            : date.toLocaleDateString(i18n.locale);
    }

    function startRename(conversation: Conversation) {
        renamingId = conversation.id;
        renameValue = conversation.title;
    }

    async function commitRename() {
        const id = renamingId;
        renamingId = null;
        if (!id) return;
        error = "";
        try {
            await conversations.rename(id, renameValue);
        } catch (e) {
            error = message(e);
        }
    }

    function onRenameKey(event: KeyboardEvent) {
        if (event.key === "Enter") commitRename();
        if (event.key === "Escape") renamingId = null;
    }

    async function remove() {
        const conversation = toDelete;
        if (!conversation || deleting) return;
        deleting = true;
        deleteError = "";
        try {
            await conversations.remove(conversation.id, deleteUploads);
            toDelete = null;
            if (activeId === conversation.id) await goto(resolve("/chat"));
        } catch (e) {
            deleteError = message(e);
        } finally {
            deleting = false;
        }
    }

    function onAction(conversation: Conversation, value: string) {
        if (value === "rename") startRename(conversation);
        if (value === "delete") {
            deleteUploads = false;
            deleteError = "";
            toDelete = conversation;
        }
    }

    function focus(node: HTMLInputElement) {
        node.focus();
        node.select();
    }

    function message(e: unknown): string {
        return e instanceof Error ? e.message : String(e);
    }
</script>

<div class="flex h-full min-h-0 flex-col gap-3">
    <button class="btn preset-filled-primary-500" onclick={onnew}>
        <PlusIcon class="size-5" />
        <span>{i18n.t("chat.newConversation")}</span>
    </button>
    <input
        class="input"
        type="search"
        placeholder={i18n.t("chat.searchConversations")}
        bind:value={search}
    />

    {#if error}
        <p class="text-sm text-error-500" role="alert">{error}</p>
    {/if}

    <nav class="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
        {#if !conversations.ready}
            <p class="py-4 text-center text-sm opacity-60">{i18n.t("common.loading")}</p>
        {:else if conversations.list.length === 0}
            <p class="py-4 text-center text-sm opacity-60">{i18n.t("chat.noConversations")}</p>
        {:else if filtered.length === 0}
            <p class="py-4 text-center text-sm opacity-60">{i18n.t("common.noMatch")}</p>
        {/if}

        {#each groups as group (group.label)}
            <h3 class="mt-3 mb-1 px-2 text-xs font-semibold uppercase opacity-60">
                {i18n.t(`chat.group.${group.label}`)}
            </h3>
            <ul class="flex flex-col gap-0.5">
                {#each group.items as conversation (conversation.id)}
                    <li
                        class="group flex items-center gap-1 rounded-base {activeId ===
                        conversation.id
                            ? 'preset-filled-primary-500'
                            : 'hover:preset-tonal'}"
                    >
                        {#if renamingId === conversation.id}
                            <input
                                class="m-1 input min-w-0 flex-1"
                                maxlength={TITLE_MAX_LENGTH}
                                aria-label={i18n.t("chat.conversationName")}
                                bind:value={renameValue}
                                onkeydown={onRenameKey}
                                onblur={commitRename}
                                use:focus
                            />
                        {:else}
                            <a
                                class="flex min-w-0 flex-1 flex-col px-2 py-1.5"
                                href={resolve(`/chat/${conversation.id}`)}
                            >
                                <span class="flex items-center gap-1.5">
                                    <span class="truncate text-sm font-medium">
                                        {conversation.title}
                                    </span>
                                    {#if turns.isRunning(conversation.id)}
                                        <LoaderIcon
                                            class="size-3.5 shrink-0 animate-spin"
                                            aria-label={i18n.t("chat.answerInProgress")}
                                        />
                                    {/if}
                                </span>
                                <span class="text-xs opacity-60">
                                    {formatTime(conversation.updatedAt)}
                                </span>
                            </a>
                            <Menu onSelect={(details) => onAction(conversation, details.value)}>
                                <Menu.Trigger
                                    class="btn-icon opacity-60 btn-icon-sm group-hover:opacity-100"
                                    aria-label={i18n.t("chat.conversationActions")}
                                >
                                    <EllipsisIcon class="size-4" />
                                </Menu.Trigger>
                                <Portal>
                                    <Menu.Positioner>
                                        <Menu.Content>
                                            <Menu.Item value="rename">
                                                <Menu.ItemText
                                                    >{i18n.t("common.rename")}</Menu.ItemText
                                                >
                                            </Menu.Item>
                                            <Menu.Item value="delete">
                                                <Menu.ItemText class="text-error-500">
                                                    {i18n.t("common.delete")}
                                                </Menu.ItemText>
                                            </Menu.Item>
                                        </Menu.Content>
                                    </Menu.Positioner>
                                </Portal>
                            </Menu>
                        {/if}
                    </li>
                {/each}
            </ul>
        {/each}
    </nav>
</div>

<Dialog
    open={toDelete !== null}
    onOpenChange={(details) => {
        if (!details.open && !deleting) toDelete = null;
    }}
>
    <Portal>
        <Dialog.Backdrop class="fixed inset-0 z-50 bg-surface-50-950/50 backdrop-blur-sm" />
        <Dialog.Positioner class="fixed inset-0 z-50 flex items-center justify-center p-4">
            <Dialog.Content
                class="w-full max-w-lg space-y-4 card preset-filled-surface-100-900 p-5 shadow-xl"
            >
                <Dialog.Title class="text-lg font-semibold"
                    >{i18n.t("chat.deleteChat")}</Dialog.Title
                >
                <Dialog.Description
                    >{i18n.t("chat.deleteDescription", {
                        title: toDelete?.title ?? ""
                    })}</Dialog.Description
                >
                <label class="flex items-start gap-2">
                    <input
                        class="mt-1 checkbox"
                        type="checkbox"
                        bind:checked={deleteUploads}
                        disabled={deleting}
                    />
                    <span>{i18n.t("chat.deleteUploads")}</span>
                </label>
                <p class="text-sm opacity-70">
                    {i18n.t("chat.deleteUploadsHint")}
                </p>
                {#if deleteError}
                    <p class="text-error-500" role="alert">{deleteError}</p>
                {/if}
                <div class="flex justify-end gap-2">
                    <button
                        class="btn preset-tonal"
                        disabled={deleting}
                        onclick={() => (toDelete = null)}>{i18n.t("common.cancel")}</button
                    >
                    <button
                        class="btn preset-filled-error-500"
                        disabled={deleting}
                        onclick={remove}
                    >
                        {deleting ? i18n.t("chat.deleting") : i18n.t("chat.deleteChat")}
                    </button>
                </div>
            </Dialog.Content>
        </Dialog.Positioner>
    </Portal>
</Dialog>
