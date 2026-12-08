<script lang="ts">
    import { getI18n, translateKnown } from "$lib/i18n";

    import { onMount } from "svelte";
    import { api, type Role, type User } from "$lib/api";

    const i18n = getI18n();

    let users = $state<User[]>([]);
    let roles = $state<Role[]>([]);
    let loading = $state(true);
    let error = $state("");

    // Editor state (null = closed).
    let editorOpen = $state(false);
    let editingUser = $state<User | null>(null);
    let userName = $state("");
    let email = $state("");
    let password = $state("");
    let selectedRoles = $state<string[]>([]);

    async function refresh() {
        error = "";
        try {
            [users, roles] = await Promise.all([
                api<User[]>("/api/users"),
                api<Role[]>("/api/roles")
            ]);
        } catch (e) {
            error = message(e);
        } finally {
            loading = false;
        }
    }

    onMount(refresh);

    function openCreate() {
        editingUser = null;
        userName = "";
        email = "";
        password = "";
        selectedRoles = [];
        editorOpen = true;
    }

    function openEdit(user: User) {
        editingUser = user;
        userName = user.userName;
        email = user.email ?? "";
        password = "";
        selectedRoles = [...user.roles];
        editorOpen = true;
    }

    async function save() {
        error = "";
        if (selectedRoles.length === 0) {
            error = i18n.t("users.selectRole");
            return;
        }
        try {
            if (editingUser) {
                await api(`/api/users/${editingUser.id}`, {
                    method: "PUT",
                    body: JSON.stringify({
                        userName,
                        email: email || null,
                        password: password || null
                    })
                });
                if (!sameMembers(selectedRoles, editingUser.roles)) {
                    await api(`/api/users/${editingUser.id}/roles`, {
                        method: "PUT",
                        body: JSON.stringify({ roles: selectedRoles })
                    });
                }
            } else {
                await api("/api/users", {
                    method: "POST",
                    body: JSON.stringify({
                        userName,
                        password,
                        email: email || null,
                        roles: selectedRoles
                    })
                });
            }
            editorOpen = false;
            await refresh();
        } catch (e) {
            error = message(e);
        }
    }

    async function remove(user: User) {
        if (!confirm(i18n.t("users.deleteConfirm", { name: user.userName }))) return;
        error = "";
        try {
            await api(`/api/users/${user.id}`, { method: "DELETE" });
            if (editingUser?.id === user.id) editorOpen = false;
            await refresh();
        } catch (e) {
            error = message(e);
        }
    }

    function message(e: unknown): string {
        return e instanceof Error ? e.message : String(e);
    }

    function sameMembers(a: string[], b: string[]): boolean {
        const sa = a.map((x) => x.toLowerCase()).sort();
        const sb = b.map((x) => x.toLowerCase()).sort();
        return sa.length === sb.length && sa.every((value, i) => value === sb[i]);
    }

    function formatDate(value: string | null): string {
        return value ? new Date(value).toLocaleString(i18n.locale) : "—";
    }
</script>

<svelte:head>
    <title>{i18n.t("users.title")}</title>
</svelte:head>

<div class="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
    <h1 class="text-2xl font-bold">{i18n.t("nav.users")}</h1>
    <button class="btn preset-filled-primary-500" onclick={openCreate}>{i18n.t("users.new")}</button
    >
</div>

{#if error}
    <div
        class="mb-6 rounded border border-error-400 bg-error-300-700 px-4 py-2 text-sm text-error-50"
        role="alert"
    >
        {error}
    </div>
{/if}

{#if editorOpen}
    <form
        class="mb-6 divide-y divide-surface-200-800 card preset-filled-surface-100-900"
        onsubmit={(event) => {
            event.preventDefault();
            save();
        }}
    >
        <header class="p-4">
            <h2 class="h5">
                {editingUser
                    ? i18n.t("users.edit", { name: editingUser.userName })
                    : i18n.t("users.create")}
            </h2>
        </header>
        <article class="grid grid-cols-1 gap-4 p-4 md:grid-cols-2">
            <label class="label">
                <span class="label-text">{i18n.t("login.username")}</span>
                <input class="input" type="text" bind:value={userName} required />
            </label>
            <label class="label">
                <span class="label-text">{i18n.t("users.email")}</span>
                <input
                    class="input"
                    type="email"
                    bind:value={email}
                    placeholder={i18n.t("users.emailOptional")}
                />
            </label>
            <label class="label">
                <span class="label-text"
                    >{editingUser ? i18n.t("users.newPassword") : i18n.t("login.password")}</span
                >
                <input
                    class="input"
                    type="password"
                    bind:value={password}
                    required={!editingUser}
                    placeholder={editingUser ? i18n.t("users.leavePassword") : ""}
                />
            </label>
            <fieldset class="fieldset">
                <legend class="legend">{i18n.t("users.roles")}</legend>
                <div class="flex flex-wrap gap-x-6 gap-y-2">
                    {#each roles as role (role.id)}
                        <label class="flex items-center gap-2">
                            <input
                                class="checkbox"
                                type="checkbox"
                                bind:group={selectedRoles}
                                value={role.name}
                            />
                            <span>{translateKnown(i18n, `roles.${role.name}`, role.name)}</span>
                        </label>
                    {/each}
                </div>
                <p class="text-sm opacity-60">{i18n.t("users.roleRequired")}</p>
            </fieldset>
        </article>
        <footer class="flex justify-end gap-2 p-4">
            <button type="button" class="btn preset-tonal" onclick={() => (editorOpen = false)}>
                {i18n.t("common.cancel")}
            </button>
            <button type="submit" class="btn preset-filled-primary-500">
                {editingUser ? i18n.t("common.save") : i18n.t("common.create")}
            </button>
        </footer>
    </form>
{/if}

{#if loading}
    <p class="py-16 text-center opacity-60">{i18n.t("common.loading")}</p>
{:else if users.length === 0}
    <div
        class="flex h-64 items-center justify-center rounded-lg border border-surface-200-800 bg-surface-100-900 text-lg opacity-60"
    >
        {i18n.t("users.empty")}
    </div>
{:else}
    <div class="table-wrap card preset-filled-surface-100-900">
        <table class="table table-zebra">
            <thead>
                <tr>
                    <th>{i18n.t("login.username")}</th>
                    <th>{i18n.t("users.email")}</th>
                    <th>{i18n.t("users.roles")}</th>
                    <th>{i18n.t("users.lastLogin")}</th>
                    <th class="text-right!">{i18n.t("common.actions")}</th>
                </tr>
            </thead>
            <tbody class="[&>tr]:hover:preset-tonal-primary">
                {#each users as user (user.id)}
                    <tr>
                        <td>{user.userName}</td>
                        <td>{user.email ?? "—"}</td>
                        <td>
                            <span class="flex flex-wrap gap-1">
                                {#each user.roles as role (role)}
                                    <span class="badge preset-tonal-primary"
                                        >{translateKnown(i18n, `roles.${role}`, role)}</span
                                    >
                                {/each}
                            </span>
                        </td>
                        <td>{formatDate(user.lastLoginAt)}</td>
                        <td class="text-right">
                            <span class="flex justify-end gap-2">
                                <button
                                    class="btn preset-tonal btn-xs"
                                    onclick={() => openEdit(user)}
                                >
                                    {i18n.t("common.edit")}
                                </button>
                                <button
                                    class="btn preset-tonal-error btn-xs"
                                    onclick={() => remove(user)}
                                >
                                    {i18n.t("common.delete")}
                                </button>
                            </span>
                        </td>
                    </tr>
                {/each}
            </tbody>
        </table>
    </div>
{/if}
