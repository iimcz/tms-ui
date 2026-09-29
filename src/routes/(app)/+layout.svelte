<script lang="ts">
    import { goto } from "$app/navigation";
    import { resolve } from "$app/paths";
    import { page } from "$app/state";
    import { auth } from "$lib/auth.svelte";
    import ThemeSwitcher from "$lib/components/ThemeSwitcher.svelte";

    import Gamepad2Icon from "@lucide/svelte/icons/gamepad-2";
    import UsersIcon from "@lucide/svelte/icons/users";
    import PackageIcon from "@lucide/svelte/icons/package";
    import MonitorIcon from "@lucide/svelte/icons/monitor";
    import LogOutIcon from "@lucide/svelte/icons/log-out";

    let { children } = $props();

    const navItems = [
        { href: "/users", label: "Users", icon: UsersIcon },
        { href: "/packages", label: "Publication Status", icon: PackageIcon },
        { href: "/pcs", label: "Remote PCs", icon: MonitorIcon }
    ] as const;

    $effect(() => {
        if (!auth.isLoggedIn) goto(resolve("/login"), { replaceState: true });
    });

    function logout() {
        auth.logout();
        goto(resolve("/login"), { replaceState: true });
    }
</script>

{#if auth.isLoggedIn}
    <div class="grid min-h-screen grid-rows-[auto_1fr_auto]">
        <header
            class="sticky top-0 z-10 border-b border-surface-200-800 bg-surface-50-950/80 backdrop-blur"
        >
            <div class="container mx-auto flex h-16 items-center justify-between gap-4 px-4">
                <span class="flex items-center gap-2 text-lg font-bold">
                    <Gamepad2Icon class="size-6" />
                    TMS Admin
                </span>
                <div class="flex items-center gap-2">
                    <ThemeSwitcher />
                    <button class="btn hover:preset-tonal" onclick={logout}>
                        <LogOutIcon class="size-5" />
                        <span>Sign out</span>
                    </button>
                </div>
            </div>
        </header>

        <div
            class="container mx-auto grid grid-cols-1 gap-8 px-4 py-8 md:grid-cols-[220px_minmax(0px,_1fr)]"
        >
            <aside class="sticky top-20 hidden self-start md:block">
                <nav class="flex flex-col gap-1">
                    {#each navItems as item (item.href)}
                        {@const Icon = item.icon}
                        <a
                            href={resolve(item.href)}
                            class="btn justify-start {page.url.pathname === item.href
                                ? 'preset-filled-primary-500'
                                : 'hover:preset-tonal'}"
                        >
                            <Icon class="size-5" />
                            <span>{item.label}</span>
                        </a>
                    {/each}
                </nav>
            </aside>
            <main class="min-w-0">
                {@render children()}
            </main>
        </div>

        <footer class="border-t py-4">
            <div class="container px-4 text-right text-sm opacity-60">TMS Admin</div>
        </footer>
    </div>
{/if}
