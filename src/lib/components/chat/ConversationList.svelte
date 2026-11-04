<script lang="ts">
    import { goto } from "$app/navigation";
    import { resolve } from "$app/paths";
    import { page } from "$app/state";
    import { Menu, Portal } from "@skeletonlabs/skeleton-svelte";
    import { conversations, TITLE_MAX_LENGTH } from "$lib/chat/conversations.svelte";
    import { turns } from "$lib/chat/turns.svelte";
    import type { Conversation } from "$lib/chat/types";

    import PlusIcon from "@lucide/svelte/icons/plus";
    import EllipsisIcon from "@lucide/svelte/icons/ellipsis";
    import LoaderIcon from "@lucide/svelte/icons/loader-circle";

    let { onnew }: { onnew: () => void } = $props();

    let search = $state("");
    let renamingId = $state<string | null>(null);
    let renameValue = $state("");
    let error = $state("");

    const activeId = $derived(page.params.id ?? null);

    const filtered = $derived.by(() => {
        const needle = search.trim().toLowerCase();
        return conversations.sorted.filter((conversation) =>
            conversation.title.toLowerCase().includes(needle)
        );
    });

    const groups = $derived.by(() => {
        const result: { label: string; items: Conversation[] }[] = [];
        for (const conversation of filtered) {
            const label = groupLabel(conversation.updatedAt);
            const group = result.find((item) => item.label === label);
            if (group) group.items.push(conversation);
            else result.push({ label, items: [conversation] });
        }
        return result;
    });

    function groupLabel(value: string): string {
        const now = new Date();
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        const day = 24 * 60 * 60 * 1000;
        const time = new Date(value).getTime();
        if (time >= startOfToday) return "Today";
        if (time >= startOfToday - day) return "Yesterday";
        if (time >= startOfToday - 6 * day) return "Last 7 days";
        return "Older";
    }

    function formatTime(value: string): string {
        const date = new Date(value);
        return groupLabel(value) === "Today"
            ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
            : date.toLocaleDateString();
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

    async function remove(conversation: Conversation) {
        if (!confirm(`Delete "${conversation.title}"? The messages and files are deleted too.`))
            return;
        error = "";
        try {
            await conversations.remove(conversation.id);
            if (activeId === conversation.id) await goto(resolve("/chat"));
        } catch (e) {
            error = message(e);
        }
    }

    function onAction(conversation: Conversation, value: string) {
        if (value === "rename") startRename(conversation);
        if (value === "delete") remove(conversation);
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
        <span>New conversation</span>
    </button>
    <input class="input" type="search" placeholder="Search conversations" bind:value={search} />

    {#if error}
        <p class="text-sm text-error-500" role="alert">{error}</p>
    {/if}

    <nav class="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
        {#if !conversations.ready}
            <p class="py-4 text-center text-sm opacity-60">Loading…</p>
        {:else if conversations.list.length === 0}
            <p class="py-4 text-center text-sm opacity-60">No conversations yet.</p>
        {:else if filtered.length === 0}
            <p class="py-4 text-center text-sm opacity-60">No match.</p>
        {/if}

        {#each groups as group (group.label)}
            <h3 class="mt-3 mb-1 px-2 text-xs font-semibold uppercase opacity-60">
                {group.label}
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
                                aria-label="Conversation name"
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
                                            aria-label="Answer in progress"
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
                                    aria-label="Conversation actions"
                                >
                                    <EllipsisIcon class="size-4" />
                                </Menu.Trigger>
                                <Portal>
                                    <Menu.Positioner>
                                        <Menu.Content>
                                            <Menu.Item value="rename">
                                                <Menu.ItemText>Rename</Menu.ItemText>
                                            </Menu.Item>
                                            <Menu.Item value="delete">
                                                <Menu.ItemText class="text-error-500">
                                                    Delete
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
