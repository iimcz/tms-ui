<script lang="ts">
    import { getI18n } from "$lib/i18n";

    import { goto } from "$app/navigation";
    import { resolve } from "$app/paths";
    import LanguageSelector from "$lib/components/LanguageSelector.svelte";
    import { auth } from "$lib/auth.svelte";

    import Gamepad2Icon from "@lucide/svelte/icons/gamepad-2";

    const i18n = getI18n();

    let userName = $state("");
    let password = $state("");
    let error = $state("");
    let busy = $state(false);

    $effect(() => {
        if (auth.isLoggedIn) goto(resolve("/"), { replaceState: true });
    });

    async function submit(event: SubmitEvent) {
        event.preventDefault();
        busy = true;
        error = "";
        try {
            await auth.login(userName, password);
            goto(resolve("/"), { replaceState: true });
        } catch (e) {
            error = e instanceof Error ? e.message : String(e);
        } finally {
            busy = false;
        }
    }
</script>

<svelte:head>
    <title>{i18n.t("login.title")}</title>
</svelte:head>

<div class="flex min-h-[70vh] items-center justify-center px-4">
    <div
        class="w-full max-w-sm rounded-lg border border-surface-200-800 bg-surface-100-900 p-6 shadow-lg"
    >
        <h1 class="mb-6 flex items-center justify-center gap-2 text-center text-2xl font-bold">
            <Gamepad2Icon class="size-6" />
            {i18n.t("app.name")}
        </h1>

        <div class="mb-4 flex justify-end">
            <LanguageSelector />
        </div>

        <form onsubmit={submit}>
            {#if error}
                <div
                    class="mb-4 rounded border border-error-400 bg-error-300-700 px-4 py-2 text-sm text-error-50"
                >
                    {error}
                </div>
            {/if}

            <div class="mb-4">
                <label for="username" class="mb-1 block text-sm font-medium"
                    >{i18n.t("login.username")}</label
                >
                <input
                    id="username"
                    name="username"
                    type="text"
                    class="input w-full"
                    autocomplete="username"
                    required
                    bind:value={userName}
                />
                <p class="field-message">{i18n.t("login.usernameRequired")}</p>
            </div>

            <div class="mb-6">
                <label for="password" class="mb-1 block text-sm font-medium"
                    >{i18n.t("login.password")}</label
                >
                <input
                    id="password"
                    name="password"
                    type="password"
                    class="input w-full"
                    autocomplete="current-password"
                    required
                    bind:value={password}
                />
                <p class="field-message">{i18n.t("login.passwordRequired")}</p>
            </div>

            <button type="submit" class="btn w-full preset-filled-primary-500" disabled={busy}>
                {busy ? i18n.t("login.signingIn") : i18n.t("login.signIn")}
            </button>
        </form>
    </div>
</div>

<style lang="postcss">
    @reference "tailwindcss";
    @reference "@skeletonlabs/skeleton";

    .input:user-invalid {
        @apply border-error-500 ring-2 ring-error-500/20;
    }

    .field-message {
        @apply mt-1 hidden text-xs text-error-500;
    }

    .input:user-invalid ~ .field-message {
        display: block;
    }
</style>
