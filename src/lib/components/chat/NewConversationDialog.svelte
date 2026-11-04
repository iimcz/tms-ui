<script lang="ts">
    import { goto } from "$app/navigation";
    import { resolve } from "$app/paths";
    import { Dialog, Portal } from "@skeletonlabs/skeleton-svelte";
    import { conversations, TITLE_MAX_LENGTH } from "$lib/chat/conversations.svelte";
    import { DEFAULT_AUTONOMY_LEVEL } from "$lib/chat/types";

    import XIcon from "@lucide/svelte/icons/x";

    // Phase 1 has the name step only. Phase 2 adds the resource and autonomy level steps
    // before it (CHAT_PLAN.md §3.3).
    let { open, onclose }: { open: boolean; onclose: () => void } = $props();

    let title = $state("");
    let submitting = $state(false);
    let error = $state("");

    const canSubmit = $derived(title.trim().length > 0 && !submitting);

    $effect(() => {
        if (open) {
            title = "";
            error = "";
        }
    });

    async function submit(event: SubmitEvent) {
        event.preventDefault();
        if (!canSubmit) return;
        submitting = true;
        error = "";
        try {
            const conversation = await conversations.create({
                title,
                autonomyLevel: DEFAULT_AUTONOMY_LEVEL,
                resources: []
            });
            onclose();
            await goto(resolve(`/chat/${conversation.id}`));
        } catch (e) {
            error = e instanceof Error ? e.message : String(e);
        } finally {
            submitting = false;
        }
    }
</script>

<Dialog {open} onOpenChange={(details) => !details.open && onclose()}>
    <Portal>
        <Dialog.Backdrop class="fixed inset-0 z-50 bg-surface-50-950/50 backdrop-blur-sm" />
        <Dialog.Positioner class="fixed inset-0 z-50 flex items-center justify-center p-4">
            <Dialog.Content
                class="w-full max-w-lg divide-y divide-surface-200-800 card preset-filled-surface-100-900 shadow-xl"
            >
                <form onsubmit={submit}>
                    <header class="flex items-center justify-between gap-4 p-4">
                        <Dialog.Title class="h5">New conversation</Dialog.Title>
                        <Dialog.CloseTrigger class="btn-icon hover:preset-tonal" aria-label="Close">
                            <XIcon class="size-5" />
                        </Dialog.CloseTrigger>
                    </header>

                    <div class="flex flex-col gap-2 p-4">
                        <label for="conversation-title" class="text-sm font-medium">Name</label>
                        <!-- svelte-ignore a11y_autofocus -->
                        <input
                            id="conversation-title"
                            class="input"
                            maxlength={TITLE_MAX_LENGTH}
                            required
                            autofocus
                            bind:value={title}
                        />
                        {#if error}
                            <p class="text-sm text-error-500" role="alert">{error}</p>
                        {/if}
                    </div>

                    <footer class="flex justify-end gap-2 p-4">
                        <button type="button" class="btn preset-tonal" onclick={onclose}>
                            Cancel
                        </button>
                        <button
                            type="submit"
                            class="btn preset-filled-primary-500"
                            disabled={!canSubmit}
                        >
                            Create
                        </button>
                    </footer>
                </form>
            </Dialog.Content>
        </Dialog.Positioner>
    </Portal>
</Dialog>
