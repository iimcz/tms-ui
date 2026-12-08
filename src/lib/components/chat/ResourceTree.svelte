<script lang="ts">
    import { getI18n } from "$lib/i18n";

    import { SvelteMap, SvelteSet } from "svelte/reactivity";
    import { chatApi } from "$lib/chat/api";
    import type { ResourceSelection } from "$lib/chat/selection.svelte";
    import { resourceKey, type ResourceNode } from "$lib/chat/types";
    import ResourceIcon from "./ResourceIcon.svelte";

    import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
    import LoaderIcon from "@lucide/svelte/icons/loader-circle";
    import XIcon from "@lucide/svelte/icons/x";

    const i18n = getI18n();

    // A custom tree, not the Skeleton TreeView: the cascade must also cover branches whose
    // children are not loaded yet, which the Zag checkbox model does not support.
    let { selection }: { selection: ResourceSelection } = $props();

    let search = $state("");
    let roots = $state<ResourceNode[]>([]);
    let rootsLoading = $state(true);
    let rootsError = $state("");

    /** Expanded nodes, by tree position. The archive can link a record from several branches. */
    const expanded = new SvelteSet<string>();
    const loading = new SvelteSet<string>();
    const errors = new SvelteMap<string, string>();

    // Debounced search; a new search cancels the previous request.
    $effect(() => {
        const text = search;
        const controller = new AbortController();
        const timer = setTimeout(async () => {
            rootsLoading = true;
            rootsError = "";
            try {
                roots = await chatApi.searchResources(text, controller.signal);
                expanded.clear();
            } catch (e) {
                if (!controller.signal.aborted) rootsError = message(e);
            } finally {
                if (!controller.signal.aborted) rootsLoading = false;
            }
        }, 300);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    });

    function positionId(node: ResourceNode, ancestors: ResourceNode[]): string {
        return [...ancestors, node].map(resourceKey).join("/");
    }

    async function toggleExpanded(node: ResourceNode, ancestors: ResourceNode[]) {
        const id = positionId(node, ancestors);
        if (expanded.has(id)) {
            expanded.delete(id);
            return;
        }
        expanded.add(id);
        if (selection.getChildren(node) || loading.has(id)) return;
        loading.add(id);
        errors.delete(id);
        try {
            selection.setChildren(node, await chatApi.children(node.kind, node.id));
        } catch (e) {
            errors.set(id, message(e));
            expanded.delete(id);
        } finally {
            loading.delete(id);
        }
    }

    function indeterminate(element: HTMLInputElement, value: boolean) {
        element.indeterminate = value;
        return {
            update(next: boolean) {
                element.indeterminate = next;
            }
        };
    }

    function message(e: unknown): string {
        return e instanceof Error ? e.message : String(e);
    }
</script>

{#snippet branch(nodes: ResourceNode[], ancestors: ResourceNode[])}
    <ul
        role={ancestors.length === 0 ? "tree" : "group"}
        aria-label={ancestors.length === 0 ? i18n.t("chat.resources") : undefined}
    >
        {#each nodes as node (resourceKey(node))}
            {@const id = positionId(node, ancestors)}
            {@const isExpanded = expanded.has(id)}
            {@const children = selection.getChildren(node)}
            {@const selectable = node.selectable !== false}
            <li
                role="treeitem"
                aria-expanded={node.hasChildren ? isExpanded : undefined}
                aria-selected={false}
                aria-checked={selectable
                    ? selection.isIndeterminate(node)
                        ? "mixed"
                        : selection.isChecked(node)
                    : undefined}
            >
                <div
                    class="flex items-center gap-1.5 rounded-base py-0.5 pr-2 hover:preset-tonal"
                    style:padding-left="{ancestors.length * 1.25}rem"
                >
                    {#if !selectable}
                        <button
                            type="button"
                            class="flex min-w-0 flex-1 items-center gap-1.5 py-1 text-left"
                            aria-expanded={isExpanded}
                            onclick={() => toggleExpanded(node, ancestors)}
                        >
                            <span class="grid size-6 shrink-0 place-items-center">
                                {@render caret(id, isExpanded)}
                            </span>
                            {@render nodeLabel(node)}
                        </button>
                    {:else}
                        {#if node.hasChildren}
                            <button
                                type="button"
                                class="btn-icon size-6 btn-icon-sm"
                                aria-label={isExpanded
                                    ? i18n.t("resources.collapse", { name: node.label })
                                    : i18n.t("resources.expand", { name: node.label })}
                                onclick={() => toggleExpanded(node, ancestors)}
                            >
                                {@render caret(id, isExpanded)}
                            </button>
                        {:else}
                            <span class="size-6 shrink-0"></span>
                        {/if}
                        <label class="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-1">
                            <input
                                class="checkbox"
                                type="checkbox"
                                checked={selection.isChecked(node)}
                                use:indeterminate={selection.isIndeterminate(node)}
                                onchange={() => selection.toggle(node, ancestors)}
                            />
                            {@render nodeLabel(node)}
                        </label>
                    {/if}
                </div>
                {#if errors.has(id)}
                    <p
                        class="text-xs text-error-500"
                        style:padding-left="{(ancestors.length + 1) * 1.25 + 0.5}rem"
                    >
                        {errors.get(id)}
                    </p>
                {/if}
                {#if isExpanded && children}
                    {@render branch(children, [...ancestors, node])}
                {/if}
            </li>
        {/each}
    </ul>
{/snippet}

{#snippet caret(id: string, isExpanded: boolean)}
    {#if loading.has(id)}
        <LoaderIcon class="size-4 animate-spin" />
    {:else}
        <ChevronRightIcon class="size-4 transition-transform {isExpanded ? 'rotate-90' : ''}" />
    {/if}
{/snippet}

{#snippet nodeLabel(node: ResourceNode)}
    <ResourceIcon kind={node.kind} class="size-4 opacity-70" />
    <span class="min-w-0">
        <span class="block truncate text-sm">{node.label}</span>
        {#if node.path && node.path.length > 0}
            <span class="block truncate text-xs opacity-60">{node.path.join(" › ")}</span>
        {/if}
    </span>
{/snippet}

<div class="grid min-h-0 grid-cols-1 gap-4 md:grid-cols-[1fr_16rem]">
    <div class="flex min-h-0 flex-col gap-2">
        <input
            class="input"
            type="search"
            placeholder={i18n.t("resources.search")}
            bind:value={search}
            onkeydown={(event) => event.key === "Enter" && event.preventDefault()}
        />
        <div class="h-80 overflow-y-auto rounded-base border border-surface-200-800 p-1 md:h-96">
            {#if rootsError}
                <p class="p-4 text-center text-sm text-error-500">{rootsError}</p>
            {:else if rootsLoading && roots.length === 0}
                <p class="p-4 text-center text-sm opacity-60">{i18n.t("common.loading")}</p>
            {:else if roots.length === 0}
                <p class="p-4 text-center text-sm opacity-60">
                    {search.trim() ? i18n.t("common.noMatch") : i18n.t("resources.empty")}
                </p>
            {:else}
                <div class={rootsLoading ? "opacity-60" : ""}>
                    {@render branch(roots, [])}
                </div>
            {/if}
        </div>
    </div>

    <div class="flex min-h-0 flex-col gap-2">
        <h3 class="text-sm font-medium">
            {i18n.t("resources.selected", { count: selection.size })}
        </h3>
        <div
            class="flex max-h-40 flex-col gap-1 overflow-y-auto rounded-base border border-surface-200-800 p-2 md:h-96 md:max-h-none"
        >
            {#each selection.refs as ref (resourceKey(ref))}
                <div class="flex items-start gap-2 rounded-base preset-tonal px-2 py-1">
                    <ResourceIcon kind={ref.kind} class="mt-0.5 size-4" />
                    <span class="min-w-0 flex-1">
                        <span class="block truncate text-sm">{ref.label}</span>
                        {#if ref.includeDescendants}
                            <span class="block text-xs opacity-60"
                                >{i18n.t("resources.withDescendants")}</span
                            >
                        {/if}
                        {#if ref.path.length > 0}
                            <span
                                class="block truncate text-xs opacity-60"
                                title={ref.path.join(" › ")}
                            >
                                {ref.path.join(" › ")}
                            </span>
                        {/if}
                    </span>
                    <button
                        type="button"
                        class="btn-icon size-5 btn-icon-sm"
                        aria-label={i18n.t("chat.remove", { name: ref.label })}
                        onclick={() => selection.remove(resourceKey(ref))}
                    >
                        <XIcon class="size-3.5" />
                    </button>
                </div>
            {:else}
                <p class="text-sm opacity-60">{i18n.t("resources.noneSelected")}</p>
            {/each}
        </div>
    </div>
</div>
