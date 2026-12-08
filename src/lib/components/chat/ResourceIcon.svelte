<script lang="ts">
    import type { ResourceKind } from "$lib/chat/types";

    import BookIcon from "@lucide/svelte/icons/book";
    import LayersIcon from "@lucide/svelte/icons/layers";
    import FileTextIcon from "@lucide/svelte/icons/file-text";
    import FolderIcon from "@lucide/svelte/icons/folder";

    let { kind, class: className = "size-4" }: { kind: ResourceKind; class?: string } = $props();

    const icons = {
        work: BookIcon,
        workVersion: LayersIcon,
        paratext: FileTextIcon,
        digitalObject: FileTextIcon,
        archiveGroup: FolderIcon
    };
    const labels = {
        work: "Work",
        workVersion: "Work version",
        paratext: "Paratext",
        digitalObject: "Digital Object",
        archiveGroup: "Folder"
    };

    const Icon = $derived(icons[kind]);
</script>

<Icon class="shrink-0 {className}" aria-label={labels[kind]} />
