<script lang="ts">
    import "../app.css";
    import favicon from "$lib/assets/favicon.svg";
    import { useI18n } from "$lib/i18n";
    import { theme } from "$lib/theme.svelte";
    import type { LayoutProps } from "./$types";

    let { children, data }: LayoutProps = $props();
    useI18n(() => data);

    $effect(() => {
        document.documentElement.setAttribute("data-mode", theme.mode);
        localStorage.setItem("mode", theme.mode);
    });
</script>

<svelte:head>
    <link rel="icon" href={favicon} />
</svelte:head>

{@render children()}
