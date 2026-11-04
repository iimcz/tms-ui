import { redirect } from "@sveltejs/kit";
import { resolve } from "$app/paths";
import { auth, Roles } from "$lib/auth.svelte";

export function load() {
    // No overview page. SPA mode runs load in the browser, so the token roles are known here.
    redirect(307, resolve(auth.hasRole(Roles.Administrator) ? "/users" : "/chat"));
}
