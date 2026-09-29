<script lang="ts">
    import Moon from "@lucide/svelte/icons/moon";
    import Sun from "@lucide/svelte/icons/sun";
    import { theme } from "$lib/theme.svelte";
</script>

<button
    class="btn hover:preset-tonal"
    onclick={() => (theme.mode = theme.mode === "dark" ? "light" : "dark")}
    title={theme.mode === "dark" ? "Switch to light mode" : "Switch to dark mode"}
>
    {#if theme.mode === "dark"}
        <Moon class="size-5" />
    {:else}
        <Sun class="size-5" />
    {/if}
</button>
