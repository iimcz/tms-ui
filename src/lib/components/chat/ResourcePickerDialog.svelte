<script lang="ts">
    import { getI18n } from "$lib/i18n";

    import { untrack } from "svelte";
    import { Dialog, Portal } from "@skeletonlabs/skeleton-svelte";
    import { ResourceSelection } from "$lib/chat/selection.svelte";
    import type { ResourceRef } from "$lib/chat/types";
    import ResourceTree from "./ResourceTree.svelte";

    import XIcon from "@lucide/svelte/icons/x";

    const i18n = getI18n();

    // Adds resources to a message after the conversation exists (CHAT_PLAN.md §2.8).
    let {
        open,
        onclose,
        onadd
    }: { open: boolean; onclose: () => void; onadd: (resources: ResourceRef[]) => void } = $props();

    let selection = $state(new ResourceSelection());
    /** Changes on each open, so the tree starts again with no search and no expanded nodes. */
    let instance = $state(0);

    $effect(() => {
        if (!open) return;
        untrack(() => {
            selection = new ResourceSelection();
            instance++;
        });
    });

    function add() {
        onadd(selection.refs);
        onclose();
    }
</script>

<Dialog {open} onOpenChange={(details) => !details.open && onclose()}>
    <Portal>
        <Dialog.Backdrop class="fixed inset-0 z-50 bg-surface-50-950/50 backdrop-blur-sm" />
        <Dialog.Positioner class="fixed inset-0 z-50 flex items-center justify-center p-4">
            <Dialog.Content
                class="max-h-full w-full max-w-4xl divide-y divide-surface-200-800 overflow-y-auto card preset-filled-surface-100-900 shadow-xl"
            >
                <header class="flex items-center justify-between gap-4 p-4">
                    <Dialog.Title class="h5">{i18n.t("chat.addResources")}</Dialog.Title>
                    <Dialog.CloseTrigger
                        class="btn-icon hover:preset-tonal"
                        aria-label={i18n.t("common.close")}
                    >
                        <XIcon class="size-5" />
                    </Dialog.CloseTrigger>
                </header>
                <div class="p-4">
                    <p class="mb-3 text-sm opacity-80">
                        {i18n.t("chat.addResourcesHint")}
                    </p>
                    {#key instance}
                        <ResourceTree {selection} />
                    {/key}
                </div>
                <footer class="flex justify-end gap-2 p-4">
                    <button type="button" class="btn preset-tonal" onclick={onclose}
                        >{i18n.t("common.cancel")}</button
                    >
                    <button
                        type="button"
                        class="btn preset-filled-primary-500"
                        disabled={selection.pending || selection.size === 0}
                        onclick={add}
                    >
                        {i18n.t("common.add")}
                    </button>
                </footer>
            </Dialog.Content>
        </Dialog.Positioner>
    </Portal>
</Dialog>
