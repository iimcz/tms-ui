import { redirect } from "@sveltejs/kit";

export function load() {
    // The dashboard has no overview page; land on user management.
    redirect(307, "/users");
}
