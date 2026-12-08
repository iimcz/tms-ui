<script lang="ts">
    import { getI18n } from "$lib/i18n";

    import Moon from "@lucide/svelte/icons/moon";
    import Sun from "@lucide/svelte/icons/sun";
    import { theme } from "$lib/theme.svelte";

    const i18n = getI18n();
</script>

<button
    class="btn hover:preset-tonal"
    onclick={() => (theme.mode = theme.mode === "dark" ? "light" : "dark")}
    title={theme.mode === "dark" ? i18n.t("nav.themeLight") : i18n.t("nav.themeDark")}
>
    {#if theme.mode === "dark"}
        <Moon class="size-5" />
    {:else}
        <Sun class="size-5" />
    {/if}
</button>
