import adapter from "@sveltejs/adapter-auto";
import { sveltekit } from "@sveltejs/kit/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
    // API_URL comes from .env / .env.[mode] files.
    const { API_URL } = loadEnv(mode, "", "");

    return {
        plugins: [
            tailwindcss(), // Must come before sveltekit
            sveltekit({
                compilerOptions: {
                    // Force runes mode for the project, except for libraries. Can be removed in svelte 6.
                    runes: ({ filename }) =>
                        filename.split(/[/\\]/).includes("node_modules") ? undefined : true
                },

                adapter: adapter()
            })
        ],
        server: {
            proxy: {
                // Proxying avoids CORS during development; PUBLIC_API_URL stays same-origin.
                "/api": API_URL
            }
        }
    };
});
