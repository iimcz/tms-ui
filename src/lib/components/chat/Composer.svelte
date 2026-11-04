<script lang="ts">
    import SendIcon from "@lucide/svelte/icons/send-horizontal";
    import SquareIcon from "@lucide/svelte/icons/square";

    // Phase 6 adds attachments and phase 7 adds resources (CHAT_PLAN.md §3.4).
    let {
        running,
        blocked = false,
        draft = $bindable(""),
        onsend,
        onstop
    }: {
        running: boolean;
        /** True when the context is full (CHAT_PLAN.md §2.6). */
        blocked?: boolean;
        draft?: string;
        onsend: (text: string) => void;
        onstop: () => void;
    } = $props();

    const canSend = $derived(!running && !blocked && draft.trim().length > 0);

    function send() {
        if (!canSend) return;
        onsend(draft.trim());
        draft = "";
    }

    function onkeydown(event: KeyboardEvent) {
        // Enter sends; Shift+Enter adds a new line. Do not send while an IME composes text.
        if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
            event.preventDefault();
            send();
        }
    }
</script>

<form
    class="border-t border-surface-200-800 p-3"
    onsubmit={(event) => {
        event.preventDefault();
        send();
    }}
>
    <div
        class="mx-auto flex max-w-3xl items-end gap-2 rounded-container border border-surface-300-700 bg-surface-50-950 p-2 focus-within:border-primary-500"
    >
        <textarea
            class="[field-sizing:content] max-h-48 min-h-10 flex-1 resize-none border-0 bg-transparent px-2 py-2 focus:ring-0"
            placeholder="Ask about the selected resources"
            aria-label="Message"
            rows="1"
            bind:value={draft}
            {onkeydown}></textarea>
        {#if running}
            <button
                type="button"
                class="btn-icon preset-filled-error-500"
                title="Stop"
                aria-label="Stop the answer"
                onclick={onstop}
            >
                <SquareIcon class="size-4" />
            </button>
        {:else}
            <button
                type="submit"
                class="btn-icon preset-filled-primary-500"
                title="Send"
                aria-label="Send"
                disabled={!canSend}
            >
                <SendIcon class="size-4" />
            </button>
        {/if}
    </div>
    <p class="mx-auto mt-1 max-w-3xl px-2 text-xs opacity-50">
        Enter sends. Shift+Enter adds a new line.
    </p>
</form>
