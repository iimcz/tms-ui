<script lang="ts">
    import { Popover, Portal } from "@skeletonlabs/skeleton-svelte";
    import { processing } from "$lib/chat/processing.svelte";
    import { resourceKey, type ResourceRef } from "$lib/chat/types";
    import ResourceIcon from "./ResourceIcon.svelte";

    import LoaderIcon from "@lucide/svelte/icons/loader-circle";
    import TriangleAlertIcon from "@lucide/svelte/icons/triangle-alert";

    let {
        resources,
        pinned,
        sessionId
    }: { resources: ResourceRef[]; pinned: ResourceRef[]; sessionId: string | null } = $props();

    const VISIBLE = 3;

    const all = $derived([...resources, ...pinned]);
    const hidden = $derived(all.length - VISIBLE);
</script>

{#snippet statusIcon(ref: ResourceRef)}
    {@const status = processing.status(sessionId, resourceKey(ref))}
    {#if status?.status === "processing"}
        <LoaderIcon class="size-3.5 shrink-0 animate-spin" aria-label="Preparing on the server" />
    {:else if status?.status === "failed"}
        <TriangleAlertIcon
            class="size-3.5 shrink-0 text-error-500"
            aria-label={status.error ?? "The server could not prepare this resource"}
        />
    {/if}
{/snippet}

{#snippet chip(ref: ResourceRef)}
    <span class="badge max-w-56 preset-tonal" title={[...ref.path, ref.label].join(" › ")}>
        <ResourceIcon kind={ref.kind} class="size-3.5" />
        <span class="truncate">{ref.label}</span>
        {@render statusIcon(ref)}
    </span>
{/snippet}

{#snippet group(label: string, refs: ResourceRef[])}
    {#if refs.length > 0}
        <h3 class="mb-1 text-xs font-semibold uppercase opacity-60">{label}</h3>
        <ul class="mb-3 flex flex-col gap-1 last:mb-0">
            {#each refs as ref (resourceKey(ref))}
                <li class="flex items-start gap-2 text-sm">
                    <ResourceIcon kind={ref.kind} class="mt-0.5 size-4" />
                    <span class="min-w-0 flex-1">
                        <span class="block">{ref.label}</span>
                        {#if ref.path.length > 0}
                            <span class="block text-xs opacity-60">{ref.path.join(" › ")}</span>
                        {/if}
                    </span>
                    {@render statusIcon(ref)}
                </li>
            {/each}
        </ul>
    {/if}
{/snippet}

<div class="flex min-w-0 flex-wrap items-center gap-1">
    {#each all.slice(0, VISIBLE) as ref (resourceKey(ref))}
        {@render chip(ref)}
    {/each}
    {#if all.length > 0}
        <Popover>
            <Popover.Trigger class="badge preset-tonal hover:preset-tonal-primary">
                {hidden > 0 ? `+${hidden} more` : "Details"}
            </Popover.Trigger>
            <Portal>
                <Popover.Positioner class="z-50">
                    <Popover.Content
                        class="max-h-96 w-80 overflow-y-auto card preset-filled-surface-100-900 p-4 shadow-xl"
                    >
                        {@render group("Base", resources)}
                        {@render group("Pinned", pinned)}
                    </Popover.Content>
                </Popover.Positioner>
            </Portal>
        </Popover>
    {/if}
</div>
