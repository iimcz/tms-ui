<script lang="ts">
    import { getI18n } from "$lib/i18n";

    import { SvelteMap, SvelteSet } from "svelte/reactivity";
    import { chatApi } from "$lib/chat/api";
    import { MAX_RESOURCE_SELECTION, type ResourceSelection } from "$lib/chat/selection.svelte";
    import { resourceKey, type ResourceNode } from "$lib/chat/types";
    import ResourceIcon from "./ResourceIcon.svelte";

    import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
    import LoaderIcon from "@lucide/svelte/icons/loader-circle";
    import XIcon from "@lucide/svelte/icons/x";

    const i18n = getI18n();

    let { selection }: { selection: ResourceSelection } = $props();

    let search = $state("");
    let roots = $state<ResourceNode[]>([]);
    let rootsLoading = $state(true);
    let rootsError = $state("");
    let selectionError = $state("");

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

    async function toggleSelection(
        event: Event & { currentTarget: HTMLInputElement },
        node: ResourceNode,
        ancestors: ResourceNode[]
    ) {
        const checked = selection.checked(node);
        // Keep the committed state visible while checking a collapsed branch loads its documents.
        event.currentTarget.checked = checked === true;
        event.currentTarget.indeterminate = checked === "mixed";
        if (selection.pending) return;
        selectionError = "";
        try {
            if (!(await selection.toggle(node, ancestors))) {
                selectionError = i18n.t("resources.selectionLimit", {
                    count: MAX_RESOURCE_SELECTION
                });
            } else if (
                node.hasChildren &&
                checked !== true &&
                !expanded.has(positionId(node, ancestors))
            ) {
                void toggleExpanded(node, ancestors);
            }
        } catch (e) {
            selectionError = message(e);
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
        aria-busy={ancestors.length === 0 && selection.pending ? true : undefined}
    >
        {#each nodes as node (resourceKey(node))}
            {@const id = positionId(node, ancestors)}
            {@const isExpanded = expanded.has(id)}
            {@const children = selection.getChildren(node)}
            {@const selectable = node.hasChildren
                ? (node.leafKeys?.length ?? 0) > 0
                : node.selectable !== false && node.kind !== "archiveGroup"}
            {@const checked = selectable && selection.checked(node)}
            <!-- svelte-ignore a11y_role_has_required_aria_props (The tree uses aria-checked for selection.) -->
            <li
                role="treeitem"
                aria-expanded={node.hasChildren ? isExpanded : undefined}
                aria-checked={selectable ? checked : undefined}
            >
                <div
                    class="flex items-center gap-1.5 rounded-base py-0.5 pr-2 {checked === true
                        ? 'preset-tonal-primary'
                        : 'hover:preset-tonal'}"
                    style:padding-left="{ancestors.length * 1.25}rem"
                >
                    {#if node.hasChildren}
                        <button
                            type="button"
                            class="btn-icon size-6 shrink-0 btn-icon-sm"
                            aria-label={isExpanded
                                ? i18n.t("resources.collapse", { name: node.label })
                                : i18n.t("resources.expand", { name: node.label })}
                            aria-expanded={isExpanded}
                            onclick={() => toggleExpanded(node, ancestors)}
                        >
                            {@render caret(id, isExpanded)}
                        </button>
                    {:else}
                        <span class="size-6 shrink-0"></span>
                    {/if}
                    {#if selectable}
                        <label class="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-1">
                            <input
                                class="checkbox shrink-0"
                                type="checkbox"
                                checked={checked === true}
                                aria-disabled={selection.pending || undefined}
                                use:indeterminate={checked === "mixed"}
                                onchange={(event) => toggleSelection(event, node, ancestors)}
                            />
                            {@render nodeLabel(node)}
                        </label>
                    {:else}
                        <span class="flex min-w-0 flex-1 items-center gap-2 py-1">
                            {@render nodeLabel(node)}
                        </span>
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
        {#if selectionError}
            <p class="text-sm text-error-500" role="alert">{selectionError}</p>
        {/if}
        <div
            class="flex max-h-40 flex-col gap-1 overflow-y-auto rounded-base border border-surface-200-800 p-2 md:h-96 md:max-h-none"
        >
            {#each selection.refs as ref (resourceKey(ref))}
                <div class="flex items-start gap-2 rounded-base preset-tonal px-2 py-1">
                    <ResourceIcon kind={ref.kind} class="mt-0.5 size-4" />
                    <span class="min-w-0 flex-1">
                        <span class="block truncate text-sm" title={ref.label}>{ref.label}</span>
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
                        disabled={selection.pending}
                        onclick={() => {
                            selectionError = "";
                            selection.remove(resourceKey(ref));
                        }}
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
