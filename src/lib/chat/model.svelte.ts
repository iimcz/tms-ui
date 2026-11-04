import { chatApi } from "./api";
import type { ModelInfo } from "./types";

/** The model info from `GET /api/chat/model`. Loaded once; it changes only on a server restart. */
class ModelStore {
    info = $state<ModelInfo | null>(null);
    #loading: Promise<void> | null = null;

    load(): Promise<void> {
        this.#loading ??= chatApi
            .getModel()
            .then((info) => {
                this.info = info;
            })
            .catch((e) => {
                // Without the info the UI still works: no context window, no file limits.
                console.warn("Cannot load the model info.", e);
                this.#loading = null;
            });
        return this.#loading;
    }
}

export const chatModel = new ModelStore();
