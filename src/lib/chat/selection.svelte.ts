import { SvelteMap } from "svelte/reactivity";
import { chatApi } from "./api";
import { resourceKey, type ResourceNode, type ResourceRef } from "./types";

export const MAX_RESOURCE_SELECTION = 200;

export class ResourceSelection {
    readonly #selected = new SvelteMap<string, ResourceRef>();
    readonly #children = new SvelteMap<string, ResourceNode[]>();
    #pending = $state(false);

    get refs(): ResourceRef[] {
        return [...this.#selected.values()];
    }

    get size(): number {
        return this.#selected.size;
    }

    get pending(): boolean {
        return this.#pending;
    }

    setChildren(parent: ResourceNode, children: ResourceNode[]): void {
        this.#children.set(resourceKey(parent), children);
    }

    getChildren(parent: ResourceNode): ResourceNode[] | undefined {
        return this.#children.get(resourceKey(parent));
    }

    checked(node: ResourceNode): boolean | "mixed" {
        const keys = node.leafKeys ?? [resourceKey(node)];
        if (keys.length && keys.every((key) => this.#selected.has(key))) return true;
        return keys.some((key) => this.#selected.has(key)) ? "mixed" : false;
    }

    /** Returns false if checking the row would exceed the session's resource limit. */
    async toggle(node: ResourceNode, ancestors: ResourceNode[]): Promise<boolean> {
        if (this.#pending) return true;
        const keys = node.leafKeys ?? [resourceKey(node)];
        if (this.checked(node) === true) {
            for (const key of keys) this.remove(key);
            return true;
        }

        if (
            this.size + keys.filter((key) => !this.#selected.has(key)).length >
            MAX_RESOURCE_SELECTION
        ) {
            return false;
        }

        const path = node.path ?? [
            ...(ancestors[0]?.path ?? []),
            ...ancestors.map((item) => item.label)
        ];
        if (!node.hasChildren) return this.#add([toRef(node, path)]);

        this.#pending = true;
        try {
            const leaves = await chatApi.descendants(node.kind, node.id);
            return this.#add(
                leaves.map((leaf) => toRef(leaf, [...path, node.label, ...(leaf.path ?? [])]))
            );
        } finally {
            this.#pending = false;
        }
    }

    remove(key: string): void {
        this.#selected.delete(key);
    }

    #add(refs: ResourceRef[]): boolean {
        const additions = refs.filter((ref) => !this.#selected.has(resourceKey(ref)));
        if (this.size + additions.length > MAX_RESOURCE_SELECTION) return false;
        for (const ref of additions) this.#selected.set(resourceKey(ref), ref);
        return true;
    }
}

function toRef(node: ResourceNode, path: string[]): ResourceRef {
    if (node.kind === "archiveGroup") throw new Error("Expected a selectable archive document.");
    return { kind: node.kind, id: node.id, label: node.label, path, includeDescendants: false };
}
