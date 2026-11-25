<script lang="ts">
    import { goto } from "$app/navigation";
    import { resolve } from "$app/paths";
    import { page } from "$app/state";
    import { auth, Roles } from "$lib/auth.svelte";
    import { conversations } from "$lib/chat/conversations.svelte";
    import { turns } from "$lib/chat/turns.svelte";
    import { chatUi } from "$lib/chat/ui.svelte";
    import ThemeSwitcher from "$lib/components/ThemeSwitcher.svelte";
    import ConversationList from "$lib/components/chat/ConversationList.svelte";

    import Gamepad2Icon from "@lucide/svelte/icons/gamepad-2";
    import BotIcon from "@lucide/svelte/icons/bot";
    import UsersIcon from "@lucide/svelte/icons/users";
    import MonitorIcon from "@lucide/svelte/icons/monitor";
    import LogOutIcon from "@lucide/svelte/icons/log-out";
    import FileTextIcon from "@lucide/svelte/icons/file-text";

    let { children } = $props();

    const allNavItems = [
        {
            href: "/chat",
            label: "Assistant",
            icon: BotIcon,
            roles: [Roles.Administrator, Roles.Researcher]
        },
        { href: "/users", label: "Users", icon: UsersIcon, roles: [Roles.Administrator] },
        { href: "/pcs", label: "Remote PCs", icon: MonitorIcon, roles: [Roles.Administrator] },
        {
            href: "/uploads",
            label: "Shared uploads",
            icon: FileTextIcon,
            roles: [Roles.Administrator]
        }
    ] as const;

    const navItems = $derived(
        allNavItems.filter((item) => item.roles.some((role) => auth.hasRole(role)))
    );

    function isActive(href: string): boolean {
        return page.url.pathname === href || page.url.pathname.startsWith(`${href}/`);
    }

    /** The Assistant pages fill the viewport and show the conversations in the sidebar. */
    const isChat = $derived(isActive("/chat"));

    $effect(() => {
        if (!auth.isLoggedIn) goto(resolve("/login"), { replaceState: true });
    });

    // The store stays open until logout or a user change.
    $effect(() => {
        if (auth.userId) conversations.open(auth.userId).then(() => turns.resume());
        else conversations.close();
    });

    function logout() {
        // Closes the database only. The history stays for the next sign-in (CHAT_PLAN.md §2.3).
        turns.detach();
        conversations.close();
        auth.logout();
        goto(resolve("/login"), { replaceState: true });
    }
</script>

{#if auth.isLoggedIn}
    <div class="grid grid-rows-[auto_1fr] {isChat ? 'h-dvh' : 'min-h-screen'}">
        <header
            class="sticky top-0 z-10 border-b border-surface-200-800 bg-surface-50-950/80 backdrop-blur"
        >
            <div
                class="flex h-16 items-center justify-between gap-4 px-4 {isChat
                    ? ''
                    : 'container mx-auto'}"
            >
                <span class="flex items-center gap-2 text-lg font-bold">
                    <Gamepad2Icon class="size-6" />
                    TMS
                </span>
                <div class="flex items-center gap-2">
                    <a class="btn hover:preset-tonal" href={resolve("/account")}>Account</a>
                    <ThemeSwitcher />
                    <button class="btn hover:preset-tonal" onclick={logout}>
                        <LogOutIcon class="size-5" />
                        <span>Sign out</span>
                    </button>
                </div>
            </div>
        </header>

        <div
            class={isChat
                ? "grid min-h-0 grid-cols-1 gap-4 p-4 md:grid-cols-[16rem_minmax(0px,_1fr)]"
                : "container mx-auto grid grid-cols-1 gap-8 px-4 py-8 md:grid-cols-[220px_minmax(0px,_1fr)]"}
        >
            <aside
                class="hidden md:flex md:flex-col md:gap-4 {isChat
                    ? 'min-h-0'
                    : 'sticky top-20 self-start'}"
            >
                <nav class="flex flex-col gap-1">
                    {#each navItems as item (item.href)}
                        {@const Icon = item.icon}
                        <a
                            href={resolve(item.href)}
                            class="btn justify-start {isActive(item.href)
                                ? 'preset-filled-primary-500'
                                : 'hover:preset-tonal'}"
                        >
                            <Icon class="size-5" />
                            <span>{item.label}</span>
                        </a>
                    {/each}
                </nav>
                {#if isChat}
                    <section
                        class="flex min-h-0 flex-1 flex-col border-t border-surface-200-800 pt-4"
                        aria-label="Conversations"
                    >
                        <ConversationList onnew={() => (chatUi.newDialogOpen = true)} />
                    </section>
                {/if}
            </aside>
            <main class="min-w-0 {isChat ? 'min-h-0' : ''}">
                {@render children()}
            </main>
        </div>
    </div>
{/if}
