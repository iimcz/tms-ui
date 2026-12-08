<script lang="ts">
    import { getI18n } from "$lib/i18n";

    import { Menu, Portal } from "@skeletonlabs/skeleton-svelte";
    import { AUTONOMY_LEVELS, CONFIDENCE_PRESETS, autonomyOption } from "$lib/chat/autonomy";
    import type { AutonomyLevel } from "$lib/chat/types";

    import CheckIcon from "@lucide/svelte/icons/check";
    import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";

    const i18n = getI18n();

    // The level applies from the next turn (CHAT_PLAN.md §2.10).
    let { level, onchange }: { level: AutonomyLevel; onchange: (level: AutonomyLevel) => void } =
        $props();

    const current = $derived(autonomyOption(level));
</script>

<Menu onSelect={(details) => onchange(details.value as AutonomyLevel)}>
    <Menu.Trigger
        class="badge preset-tonal-primary hover:preset-filled-primary-500"
        title={i18n.t("autonomy.changeHint", {
            description: i18n.t(`autonomy.${current.value}.description`)
        })}
    >
        {i18n.t(`autonomy.${current.value}.name`)}
        <ChevronDownIcon class="size-3" />
    </Menu.Trigger>
    <Portal>
        <Menu.Positioner>
            <Menu.Content class="w-80">
                {#each AUTONOMY_LEVELS as option (option.value)}
                    <Menu.Item value={option.value} class="items-start">
                        <span class="flex w-full flex-col gap-1 py-1">
                            <span class="flex items-center gap-2 font-semibold">
                                {i18n.t(`autonomy.${option.value}.name`)}
                                {#if option.value === level}
                                    <CheckIcon class="size-4" />
                                {/if}
                            </span>
                            <span class="text-xs whitespace-normal opacity-80">
                                {i18n.t(`autonomy.${option.value}.description`)}
                            </span>
                            <span class="flex flex-wrap gap-1">
                                {#each option.sources as confidence (confidence)}
                                    <span class="badge text-xs {CONFIDENCE_PRESETS[confidence]}">
                                        {i18n.t(`autonomy.source.${confidence}`)}
                                    </span>
                                {/each}
                            </span>
                        </span>
                    </Menu.Item>
                {/each}
            </Menu.Content>
        </Menu.Positioner>
    </Portal>
</Menu>
