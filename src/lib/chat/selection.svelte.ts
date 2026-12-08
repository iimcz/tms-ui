import { SvelteMap } from "svelte/reactivity";
import { resourceKey, type ResourceNode, type ResourceRef } from "./types";

/**
 * Cascading checkbox state of the resource tree (CHAT_PLAN.md §2.7).
 *
 * The selection stores the smallest set of references: a node whose children are all
 * checked is stored as one reference with `includeDescendants`. State is keyed by resource
 * key, not by tree position, so a Paratext that shows in more than one place has the same
 * state in each place:
 *
 * - A node is checked when a selected reference covers its key: the reference itself, or a
 *   loaded descendant of it.
 * - Unchecking a node removes its key from every reference that covers it.
 */
export class ResourceSelection {
    readonly #selected = new SvelteMap<string, ResourceRef>();
    /** Loaded children, by parent key. */
    readonly #children = new SvelteMap<string, ResourceNode[]>();

    /** Keys of the selected references and of all their loaded descendants. */
    readonly #covered = $derived.by(() => {
        const covered: string[] = [];
        for (const key of this.#selected.keys()) this.#collect(key, covered);
        return covered;
    });

    get refs(): ResourceRef[] {
        return [...this.#selected.values()];
    }

    get size(): number {
        return this.#selected.size;
    }

    setChildren(parent: ResourceNode, children: ResourceNode[]): void {
        this.#children.set(resourceKey(parent), children);
    }

    getChildren(parent: ResourceNode): ResourceNode[] | undefined {
        return this.#children.get(resourceKey(parent));
    }

    isChecked(node: ResourceNode): boolean {
        return this.#covered.includes(resourceKey(node));
    }

    /** True when the node is not checked but some loaded descendant is. */
    isIndeterminate(node: ResourceNode): boolean {
        if (this.isChecked(node)) return false;
        const descendants: string[] = [];
        this.#collect(resourceKey(node), descendants);
        return descendants.some((key) => key !== resourceKey(node) && this.#covered.includes(key));
    }

    /** `ancestors` is the tree path from a root node to the parent of `node`. */
    toggle(node: ResourceNode, ancestors: ResourceNode[]): void {
        if (node.selectable === false || node.kind === "archiveGroup") return;
        if (this.isChecked(node)) this.#uncheck(node);
        else this.#check(node, ancestors);
    }

    remove(key: string): void {
        this.#selected.delete(key);
    }

    #check(node: ResourceNode, ancestors: ResourceNode[]) {
        const descendants: string[] = [];
        this.#collect(resourceKey(node), descendants);
        descendants.forEach((key) => this.#selected.delete(key));
        this.#selected.set(resourceKey(node), toRef(node, ancestors));

        // Collapse upward: a parent with all children checked replaces its children.
        for (let level = ancestors.length - 1; level >= 0; level--) {
            const parent = ancestors[level];
            const siblings = this.getChildren(parent) ?? [];
            if (!siblings.every((item) => this.isChecked(item))) break;
            siblings.forEach((item) => this.#selected.delete(resourceKey(item)));
            this.#selected.set(resourceKey(parent), toRef(parent, ancestors.slice(0, level)));
        }
    }

    #uncheck(node: ResourceNode) {
        const key = resourceKey(node);
        this.#selected.delete(key);
        // Each pass splits one covering reference. Stop when no reference covers the key.
        while (this.#covered.includes(key)) {
            const path = this.#findCoverPath(key);
            if (!path) break;
            this.#split(path, key);
        }
    }

    /**
     * Returns the path from a selected reference down to the parent of `key`, through
     * loaded children only. Returns null when no reference covers the key.
     */
    #findCoverPath(key: string): ResourceNode[] | null {
        for (const ref of this.#selected.values()) {
            const path = this.#pathTo(refNode(ref), key, []);
            if (path) return path;
        }
        return null;
    }

    #pathTo(from: ResourceNode, key: string, visited: string[]): ResourceNode[] | null {
        const fromKey = resourceKey(from);
        if (visited.includes(fromKey)) return null;
        visited.push(fromKey);
        for (const child of this.getChildren(from) ?? []) {
            if (resourceKey(child) === key) return [from];
            const rest = this.#pathTo(child, key, visited);
            if (rest) return [from, ...rest];
        }
        return null;
    }

    /** Replaces the reference at `path[0]` with the siblings along the path, except `key`. */
    #split(path: ResourceNode[], key: string) {
        this.#selected.delete(resourceKey(path[0]));
        for (let level = 0; level < path.length; level++) {
            const next = level + 1 < path.length ? resourceKey(path[level + 1]) : key;
            for (const sibling of this.getChildren(path[level]) ?? []) {
                const siblingKey = resourceKey(sibling);
                if (siblingKey !== next && siblingKey !== key) {
                    this.#selected.set(siblingKey, toRef(sibling, path.slice(0, level + 1)));
                }
            }
        }
    }

    /** Adds `key` and the keys of all its loaded descendants to `into`. */
    #collect(key: string, into: string[]) {
        if (into.includes(key)) return;
        into.push(key);
        for (const child of this.#children.get(key) ?? []) this.#collect(resourceKey(child), into);
    }
}

/** A tree node for a stored reference, so the tree methods can start from it. */
function refNode(ref: ResourceRef): ResourceNode {
    return {
        kind: ref.kind,
        id: ref.id,
        label: ref.label,
        hasChildren: ref.includeDescendants,
        path: ref.path
    };
}

function toRef(node: ResourceNode, ancestors: ResourceNode[]): ResourceRef {
    if (node.kind === "archiveGroup") throw new Error("Archive groups cannot be selected.");
    // Search results and stored references carry their path. A tree node gets it from its
    // ancestors, after the path of the top ancestor.
    const prefix = ancestors[0]?.path ?? [];
    return {
        kind: node.kind,
        id: node.id,
        label: node.label,
        path: node.path ?? [...prefix, ...ancestors.map((item) => item.label)],
        includeDescendants: node.hasChildren
    };
}
