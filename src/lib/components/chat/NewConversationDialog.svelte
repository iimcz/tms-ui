<script lang="ts">
    import { getI18n } from "$lib/i18n";

    import { untrack } from "svelte";
    import { goto } from "$app/navigation";
    import { resolve } from "$app/paths";
    import { Dialog, Portal } from "@skeletonlabs/skeleton-svelte";
    import { AUTONOMY_LEVELS, CONFIDENCE_PRESETS, autonomyOption } from "$lib/chat/autonomy";
    import { conversations, TITLE_MAX_LENGTH } from "$lib/chat/conversations.svelte";
    import { ResourceSelection } from "$lib/chat/selection.svelte";
    import { ensureSession } from "$lib/chat/session";
    import { DEFAULT_AUTONOMY_LEVEL, type AutonomyLevel } from "$lib/chat/types";
    import ResourceTree from "./ResourceTree.svelte";

    import XIcon from "@lucide/svelte/icons/x";

    const i18n = getI18n();

    let { open, onclose }: { open: boolean; onclose: () => void } = $props();

    const STEPS = ["chat.resources", "chat.autonomy", "common.name"] as const;

    let step = $state(0);
    let selection = $state(new ResourceSelection());
    let autonomyLevel = $state<AutonomyLevel>(DEFAULT_AUTONOMY_LEVEL);
    let title = $state("");
    /** After the user types a name, a selection change no longer replaces it. */
    let titleEdited = $state(false);
    let submitting = $state(false);
    let error = $state("");
    /** Changes on each open, so the tree starts again with no search and no expanded nodes. */
    let instance = $state(0);

    const canContinue = $derived(step !== 2 || title.trim().length > 0);

    // Resets the form on each open. Only `open` is a dependency; untrack the rest, because
    // `instance++` reads the value it writes.
    $effect(() => {
        if (!open) return;
        untrack(() => {
            step = 0;
            selection = new ResourceSelection();
            autonomyLevel = DEFAULT_AUTONOMY_LEVEL;
            title = "";
            titleEdited = false;
            error = "";
            instance++;
        });
    });

    /** For example "Tunnel Runner +2 more" (CHAT_PLAN.md §3.3). */
    function suggestedTitle(): string {
        const refs = selection.refs;
        const first = refs.find((ref) => ref.kind === "work") ?? refs[0];
        if (!first) return i18n.t("chat.newConversation");
        const more = refs.length - 1;
        return (
            more > 0 ? i18n.t("chat.summaryMore", { name: first.label, count: more }) : first.label
        ).slice(0, TITLE_MAX_LENGTH);
    }

    function next() {
        if (!canContinue) return;
        step++;
        if (step === 2 && !titleEdited) title = suggestedTitle();
    }

    async function submit(event: SubmitEvent) {
        event.preventDefault();
        if (step < STEPS.length - 1) {
            next();
            return;
        }
        if (!canContinue || submitting) return;
        submitting = true;
        error = "";
        try {
            const conversation = await conversations.create({
                title,
                autonomyLevel,
                resources: selection.refs
            });
            onclose();
            // Pre-processing runs in the background; the chat does not wait for it (§2.4).
            // On a failure, the first turn tries again.
            ensureSession(conversation.id).catch((e) =>
                console.warn("Cannot create the chat session.", e)
            );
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
                class="max-h-full w-full max-w-4xl overflow-y-auto card preset-filled-surface-100-900 shadow-xl"
            >
                <form class="divide-y divide-surface-200-800" onsubmit={submit}>
                    <header class="flex items-center justify-between gap-4 p-4">
                        <div>
                            <Dialog.Title class="h5">{i18n.t("chat.newConversation")}</Dialog.Title>
                            <ol class="mt-1 flex gap-3 text-sm">
                                {#each STEPS as label, index (label)}
                                    <li
                                        class={index === step
                                            ? "font-semibold text-primary-500"
                                            : "opacity-60"}
                                        aria-current={index === step ? "step" : undefined}
                                    >
                                        {index + 1}. {i18n.t(label)}
                                    </li>
                                {/each}
                            </ol>
                        </div>
                        <Dialog.CloseTrigger
                            class="btn-icon hover:preset-tonal"
                            aria-label={i18n.t("common.close")}
                        >
                            <XIcon class="size-5" />
                        </Dialog.CloseTrigger>
                    </header>

                    <div class="p-4">
                        {#key instance}
                            <div class={step === 0 ? "" : "hidden"}>
                                <p class="mb-3 text-sm opacity-80">
                                    {i18n.t("chat.newResourcesHint")}
                                </p>
                                <ResourceTree {selection} />
                            </div>
                        {/key}

                        {#if step === 1}
                            <fieldset class="flex flex-col gap-3">
                                <legend class="mb-3 text-sm opacity-80">
                                    {i18n.t("chat.newAutonomyHint")}
                                </legend>
                                {#each AUTONOMY_LEVELS as option (option.value)}
                                    <label
                                        class="flex cursor-pointer gap-3 rounded-base border p-3 {autonomyLevel ===
                                        option.value
                                            ? 'border-primary-500 preset-tonal-primary'
                                            : 'border-surface-200-800 hover:preset-tonal'}"
                                    >
                                        <input
                                            class="mt-1 radio"
                                            type="radio"
                                            name="autonomy"
                                            value={option.value}
                                            bind:group={autonomyLevel}
                                        />
                                        <span class="flex flex-col gap-1">
                                            <span class="font-semibold"
                                                >{i18n.t(`autonomy.${option.value}.name`)}</span
                                            >
                                            <span class="text-sm opacity-80">
                                                {i18n.t(`autonomy.${option.value}.description`)}
                                            </span>
                                            <span class="flex flex-wrap gap-1">
                                                {#each option.sources as confidence (confidence)}
                                                    <span
                                                        class="badge {CONFIDENCE_PRESETS[
                                                            confidence
                                                        ]}"
                                                    >
                                                        {i18n.t(`autonomy.source.${confidence}`)}
                                                    </span>
                                                {/each}
                                            </span>
                                        </span>
                                    </label>
                                {/each}
                            </fieldset>
                        {:else if step === 2}
                            <div class="flex flex-col gap-4">
                                <div class="flex flex-col gap-2">
                                    <label for="conversation-title" class="text-sm font-medium">
                                        {i18n.t("common.name")}
                                    </label>
                                    <!-- svelte-ignore a11y_autofocus -->
                                    <input
                                        id="conversation-title"
                                        class="input"
                                        maxlength={TITLE_MAX_LENGTH}
                                        required
                                        autofocus
                                        bind:value={title}
                                        oninput={() => (titleEdited = true)}
                                    />
                                </div>
                                <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                                    <dt class="opacity-60">{i18n.t("chat.resources")}</dt>
                                    <dd>
                                        {selection.refs.map((ref) => ref.label).join(", ") ||
                                            i18n.t("chat.noneSelected")}
                                    </dd>
                                    <dt class="opacity-60">{i18n.t("chat.autonomy")}</dt>
                                    <dd>
                                        {i18n.t(
                                            `autonomy.${autonomyOption(autonomyLevel).value}.name`
                                        )}
                                    </dd>
                                </dl>
                            </div>
                        {/if}

                        {#if error}
                            <p class="mt-3 text-sm text-error-500" role="alert">{error}</p>
                        {/if}
                    </div>

                    <footer class="flex items-center justify-between gap-2 p-4">
                        <span class="text-sm opacity-60">
                            {#if step === 0}{i18n.t("chat.resourcesOptional")}{/if}
                        </span>
                        <div class="flex gap-2">
                            {#if step > 0}
                                <button
                                    type="button"
                                    class="btn preset-tonal"
                                    onclick={() => step--}
                                >
                                    {i18n.t("common.back")}
                                </button>
                            {:else}
                                <button type="button" class="btn preset-tonal" onclick={onclose}>
                                    {i18n.t("common.cancel")}
                                </button>
                            {/if}
                            <button
                                type="submit"
                                class="btn preset-filled-primary-500"
                                disabled={!canContinue || submitting}
                            >
                                {step === STEPS.length - 1
                                    ? i18n.t("common.create")
                                    : i18n.t("common.next")}
                            </button>
                        </div>
                    </footer>
                </form>
            </Dialog.Content>
        </Dialog.Positioner>
    </Portal>
</Dialog>
