<script lang="ts">
    import { onMount } from "svelte";
    import { api, type Role, type User } from "$lib/api";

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
            error = "Select at least one role.";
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
        if (!confirm(`Delete user "${user.userName}"?`)) return;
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
        return value ? new Date(value).toLocaleString() : "—";
    }
</script>

<svelte:head>
    <title>Users — TMS Admin</title>
</svelte:head>

<div class="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
    <h1 class="text-2xl font-bold">Users</h1>
    <button class="btn preset-filled-primary-500" onclick={openCreate}>New user</button>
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
            <h2 class="h5">{editingUser ? `Edit "${editingUser.userName}"` : "Create user"}</h2>
        </header>
        <article class="grid grid-cols-1 gap-4 p-4 md:grid-cols-2">
            <label class="label">
                <span class="label-text">Username</span>
                <input class="input" type="text" bind:value={userName} required />
            </label>
            <label class="label">
                <span class="label-text">Email</span>
                <input class="input" type="email" bind:value={email} placeholder="optional" />
            </label>
            <label class="label">
                <span class="label-text">{editingUser ? "New password" : "Password"}</span>
                <input
                    class="input"
                    type="password"
                    bind:value={password}
                    required={!editingUser}
                    placeholder={editingUser ? "leave blank to keep" : ""}
                />
            </label>
            <fieldset class="fieldset">
                <legend class="legend">Roles</legend>
                <div class="flex flex-wrap gap-x-6 gap-y-2">
                    {#each roles as role (role.id)}
                        <label class="flex items-center gap-2">
                            <input
                                class="checkbox"
                                type="checkbox"
                                bind:group={selectedRoles}
                                value={role.name}
                            />
                            <span>{role.name}</span>
                        </label>
                    {/each}
                </div>
                <p class="text-sm opacity-60">At least one role is required.</p>
            </fieldset>
        </article>
        <footer class="flex justify-end gap-2 p-4">
            <button type="button" class="btn preset-tonal" onclick={() => (editorOpen = false)}>
                Cancel
            </button>
            <button type="submit" class="btn preset-filled-primary-500">
                {editingUser ? "Save" : "Create"}
            </button>
        </footer>
    </form>
{/if}

{#if loading}
    <p class="py-16 text-center opacity-60">Loading…</p>
{:else if users.length === 0}
    <div
        class="flex h-64 items-center justify-center rounded-lg border border-surface-200-800 bg-surface-100-900 text-lg opacity-60"
    >
        No users yet.
    </div>
{:else}
    <div class="table-wrap card preset-filled-surface-100-900">
        <table class="table table-zebra">
            <thead>
                <tr>
                    <th>Username</th>
                    <th>Email</th>
                    <th>Roles</th>
                    <th>Last login</th>
                    <th class="text-right!">Actions</th>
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
                                    <span class="badge preset-tonal-primary">{role}</span>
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
                                    Edit
                                </button>
                                <button
                                    class="btn preset-tonal-error btn-xs"
                                    onclick={() => remove(user)}
                                >
                                    Delete
                                </button>
                            </span>
                        </td>
                    </tr>
                {/each}
            </tbody>
        </table>
    </div>
{/if}
