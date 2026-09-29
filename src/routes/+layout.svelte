<script lang="ts">
    import "../app.css";
    import favicon from "$lib/assets/favicon.svg";
    import { theme } from "$lib/theme.svelte";

    let { children } = $props();

    $effect(() => {
        document.documentElement.setAttribute("data-mode", theme.mode);
        localStorage.setItem("mode", theme.mode);
    });
</script>

<svelte:head>
    <link rel="icon" href={favicon} />
</svelte:head>

{@render children()}
