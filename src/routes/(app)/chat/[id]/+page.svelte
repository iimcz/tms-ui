<script lang="ts">
    import { goto } from "$app/navigation";
    import { resolve } from "$app/paths";
    import { page } from "$app/state";
    import AutonomyMenu from "$lib/components/chat/AutonomyMenu.svelte";
    import LoaderIcon from "@lucide/svelte/icons/loader-circle";
    import { conversations } from "$lib/chat/conversations.svelte";
    import { loadMessages } from "$lib/chat/messages";
    import { chatModel } from "$lib/chat/model.svelte";
    import { ensureSession, recovering, recoverSession } from "$lib/chat/session";
    import { processing } from "$lib/chat/processing.svelte";
    import { contextLevel, estimateTokens, TOKENS_PER_IMAGE, usedTokens } from "$lib/chat/tokens";
    import { turns } from "$lib/chat/turns.svelte";
    import type { ChatMessage } from "$lib/chat/types";
    import Composer from "$lib/components/chat/Composer.svelte";
    import ContextMeter from "$lib/components/chat/ContextMeter.svelte";
    import MessageList from "$lib/components/chat/MessageList.svelte";
    import ResourceChips from "$lib/components/chat/ResourceChips.svelte";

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

    let draft = $state("");
    let imageCount = $state(0);
    let composer = $state<{ addFiles: (files: Iterable<File>) => Promise<void> }>();
    let dragging = $state(false);

    // Loads the pre-processing state of the session, and polls while items are not ready.
    // When the server lost the session, creates it again (CHAT_PLAN.md §2.5).
    $effect(() => {
        const sessionId = conversation?.sessionId;
        const id = conversationId;
        if (!sessionId || !id) return;
        processing.watch(sessionId, () => {
            recoverSession(id, sessionId).catch((e) => {
                error = `Cannot prepare the resources again: ${e instanceof Error ? e.message : String(e)}`;
            });
        });
        return () => processing.stop(sessionId);
    });

    function ondrop(event: DragEvent) {
        event.preventDefault();
        dragging = false;
        const files = [...(event.dataTransfer?.files ?? [])];
        if (files.length > 0) composer?.addFiles(files);
    }

    function ondragover(event: DragEvent) {
        if (!event.dataTransfer?.types.includes("Files")) return;
        event.preventDefault();
        dragging = true;
    }
    /** A draft for the next conversation. Only "New conversation with the same resources" sets it. */
    let carryDraft: string | null = null;

    // The page component stays when the user opens another conversation; the draft must not.
    $effect(() => {
        void conversationId;
        draft = carryDraft ?? "";
        carryDraft = null;
    });

    $effect(() => {
        chatModel.load();
    });

    /** Context usage (CHAT_PLAN.md §2.6). The last reported usage wins over the model info. */
    const context = $derived.by(() => {
        if (!conversation) return null;
        const contextWindow =
            conversation.lastUsage?.contextWindow ?? chatModel.info?.contextWindow ?? null;
        if (!contextWindow) return null;
        const used = usedTokens(conversation, messages);
        const draftTokens =
            (draft.trim() ? estimateTokens(draft) : 0) + imageCount * TOKENS_PER_IMAGE;
        return {
            ...used,
            draft: draftTokens,
            contextWindow,
            full: contextLevel(used.tokens + draftTokens, contextWindow) === "full"
        };
    });

    /** Starts a new conversation with the same resources and level, for a full context. */
    async function continueInNewConversation() {
        if (!conversation) return;
        const next = await conversations.create({
            title: `${conversation.title} (continued)`,
            autonomyLevel: conversation.autonomyLevel,
            resources: [...conversation.resources, ...conversation.pinnedResources]
        });
        ensureSession(next.id).catch((e) => console.warn("Cannot create the chat session.", e));
        carryDraft = draft;
        await goto(resolve(`/chat/${next.id}`));
    }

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

<!-- Drop target for files (CHAT_PLAN.md §3.4); the attach button is the keyboard path. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
    class="relative flex h-full flex-col rounded-lg border bg-surface-100-900 {dragging
        ? 'border-primary-500'
        : 'border-surface-200-800'}"
    {ondrop}
    {ondragover}
    ondragleave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) dragging = false;
    }}
>
    {#if dragging}
        <div
            class="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-lg bg-primary-500/10 text-lg font-medium"
        >
            Drop files to attach them
        </div>
    {/if}
    <header class="flex flex-col gap-2 border-b border-surface-200-800 p-4">
        <div class="flex items-center gap-2">
            <h1 class="min-w-0 flex-1 truncate text-lg font-bold">
                {conversation?.title ??
                    (conversations.ready ? "Conversation not found" : "Loading…")}
            </h1>
            {#if context}
                <ContextMeter
                    used={context.tokens}
                    draft={context.draft}
                    contextWindow={context.contextWindow}
                    exact={context.exact}
                />
            {/if}
            {#if conversation}
                <AutonomyMenu
                    level={conversation.autonomyLevel}
                    onchange={(level) =>
                        run(() => conversations.setAutonomyLevel(conversation.id, level))}
                />
            {/if}
        </div>
        {#if conversation}
            <ResourceChips
                resources={conversation.resources}
                pinned={conversation.pinnedResources}
                pinnedDocuments={conversation.pinnedDocuments}
                sessionId={conversation.sessionId}
                onunpinresource={(key) =>
                    run(() => conversations.unpinResource(conversation.id, key))}
                onunpindocument={(attachmentId) =>
                    run(() => conversations.unpinDocument(conversation.id, attachmentId))}
            />
            {#if recovering.has(conversation.id)}
                <p class="flex items-center gap-2 text-sm text-warning-600-400" role="status">
                    <LoaderIcon class="size-4 animate-spin" />
                    The server lost the prepared resources. Preparing them again…
                </p>
            {/if}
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
                sessionId={conversation.sessionId}
                onregenerate={(message) =>
                    message.role === "assistant" && run(() => turns.regenerate(message))}
            />
        {/if}
        {#if error}
            <p class="px-4 text-sm text-error-500" role="alert">{error}</p>
        {/if}
        {#if context?.full}
            <div
                class="mx-auto mb-1 flex w-full max-w-3xl flex-wrap items-center gap-2 rounded-base border border-error-500 px-3 py-2 text-sm"
                role="alert"
            >
                <span class="flex-1">
                    {draft.trim()
                        ? "This message does not fit in the context of the model. Shorten it, or start a new conversation."
                        : "The context of the model is full. Start a new conversation to continue."}
                </span>
                <button
                    class="btn preset-filled-primary-500 btn-sm"
                    onclick={() => run(continueInNewConversation)}
                >
                    New conversation with the same resources
                </button>
            </div>
        {/if}
        <Composer
            bind:this={composer}
            bind:draft
            onimagecount={(count) => (imageCount = count)}
            conversationId={conversation.id}
            sessionId={conversation.sessionId}
            blocked={context?.full ?? false}
            {running}
            onsend={(input) => run(() => turns.send(conversation.id, input))}
            onstop={() => run(() => turns.stop(conversation.id))}
        />
    {/if}
</div>
