<script lang="ts">
    import { onMount } from "svelte";
    import { api } from "$lib/api";

    interface PersonalToken {
        id: string;
        name: string;
        scopes: string[];
        createdAt: string;
        expiresAt: string;
        revokedAt: string | null;
    }

    const endpoint = "/api/mcp/tokens";
    let tokens = $state<PersonalToken[]>([]);
    let name = $state("");
    let days = $state(30);
    let documents = $state(true);
    let archive = $state(false);
    let secret = $state("");
    let error = $state("");
    let busy = $state(false);
    let loaded = $state(false);
    const date = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

    async function load() {
        tokens = await api<PersonalToken[]>(endpoint);
        loaded = true;
    }

    onMount(() => {
        load().catch(showError);
    });

    function showError(cause: unknown) {
        error = cause instanceof Error ? cause.message : "Could not manage MCP tokens.";
    }

    async function create(event: SubmitEvent) {
        event.preventDefault();
        const scopes = [
            documents ? "documents:read" : null,
            archive ? "archive:read" : null
        ].filter((scope) => scope !== null);
        if (busy || !name.trim() || scopes.length === 0) return;
        busy = true;
        error = "";
        secret = "";
        try {
            const expiresAt = new Date(Date.now() + days * 86_400_000).toISOString();
            const created = await api<PersonalToken & { secret: string }>(endpoint, {
                method: "POST",
                body: JSON.stringify({ name: name.trim(), scopes, expiresAt })
            });
            secret = created.secret;
            name = "";
            await load();
        } catch (cause) {
            showError(cause);
        } finally {
            busy = false;
        }
    }

    async function revoke(token: PersonalToken) {
        busy = true;
        error = "";
        try {
            await api(`${endpoint}/${encodeURIComponent(token.id)}`, { method: "DELETE" });
            await load();
        } catch (cause) {
            showError(cause);
        } finally {
            busy = false;
        }
    }
</script>

<svelte:head><title>Account · TMS</title></svelte:head>

<section class="space-y-5">
    <h1 class="text-2xl font-semibold">MCP personal access tokens</h1>
    <form class="card-border flex flex-wrap items-end gap-3 card p-4" onsubmit={create}>
        <label class="label flex-1">
            <span>Token name</span>
            <input class="input" required maxlength="100" bind:value={name} />
        </label>
        <label class="label">
            <span>Expires in</span>
            <select class="select" bind:value={days}>
                <option value={7}>7 days</option>
                <option value={30}>30 days</option>
                <option value={90}>90 days</option>
            </select>
        </label>
        <button class="btn preset-filled-primary-500" disabled={busy || (!documents && !archive)}
            >Create token</button
        >
        <fieldset class="flex w-full flex-wrap gap-3 text-sm">
            <legend>Read access</legend>
            <label class="inline-flex items-center gap-2">
                <input type="checkbox" class="checkbox" bind:checked={documents} />
                Shared documents
            </label>
            <label class="inline-flex items-center gap-2">
                <input type="checkbox" class="checkbox" bind:checked={archive} />
                CollectiveAccess catalogue
            </label>
        </fieldset>
    </form>
    {#if secret}
        <label class="card-border label card p-4">
            <span>Copy this token now. It is displayed once.</span>
            <input
                class="input font-mono"
                readonly
                value={secret}
                onfocus={(event) => event.currentTarget.select()}
            />
        </label>
    {/if}
    {#if error}
        <p class="text-error-500" role="alert">{error}</p>
    {/if}
    {#if tokens.length}
        <div class="overflow-x-auto">
            <table class="table">
                <thead
                    ><tr
                        ><th>Name</th><th>Scopes</th><th>Created</th><th>Expires</th><th>Status</th
                        ><th>Action</th></tr
                    ></thead
                >
                <tbody>
                    {#each tokens as token (token.id)}
                        {@const expired = Date.parse(token.expiresAt) <= Date.now()}
                        <tr>
                            <td>{token.name}</td><td>{token.scopes.join(", ")}</td>
                            <td>{date.format(new Date(token.createdAt))}</td>
                            <td>{date.format(new Date(token.expiresAt))}</td>
                            <td>{token.revokedAt ? "Revoked" : expired ? "Expired" : "Active"}</td>
                            <td>
                                {#if !token.revokedAt && !expired}
                                    <button
                                        class="btn preset-tonal-error btn-sm"
                                        disabled={busy}
                                        onclick={() => revoke(token)}>Revoke</button
                                    >
                                {/if}
                            </td>
                        </tr>
                    {/each}
                </tbody>
            </table>
        </div>
    {:else if loaded}
        <p class="text-sm opacity-70">No tokens issued.</p>
    {/if}
</section>
