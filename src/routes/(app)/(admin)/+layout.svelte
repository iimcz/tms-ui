<script lang="ts">
    import { goto } from "$app/navigation";
    import { resolve } from "$app/paths";
    import { auth, Roles } from "$lib/auth.svelte";

    let { children } = $props();

    // Navigation guard only; the backend rejects non-admin requests on these endpoints.
    const allowed = $derived(auth.hasRole(Roles.Administrator));

    $effect(() => {
        if (auth.isLoggedIn && !allowed) goto(resolve("/chat"), { replaceState: true });
    });
</script>

{#if allowed}
    {@render children()}
{/if}
