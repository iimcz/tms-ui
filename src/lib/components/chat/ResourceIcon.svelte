<script lang="ts">
    import { getI18n } from "$lib/i18n";

    import type { ResourceKind } from "$lib/chat/types";

    import BookIcon from "@lucide/svelte/icons/book";
    import LayersIcon from "@lucide/svelte/icons/layers";
    import FileTextIcon from "@lucide/svelte/icons/file-text";
    import FolderIcon from "@lucide/svelte/icons/folder";

    const i18n = getI18n();

    let { kind, class: className = "size-4" }: { kind: ResourceKind; class?: string } = $props();

    const icons = {
        work: BookIcon,
        workVersion: LayersIcon,
        paratext: FileTextIcon,
        digitalObject: FileTextIcon,
        archiveGroup: FolderIcon
    };

    const Icon = $derived(icons[kind]);
</script>

<Icon class="shrink-0 {className}" aria-label={i18n.t(`resources.${kind}`)} />
