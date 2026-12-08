// In-browser stand-in for /api/chat, selected by PUBLIC_CHAT_MOCK. The archive data is
// invented but has the mas-asec shape (CHAT_PLAN.md §2.7): Guid ids for Works and versions,
// integer ids for Paratexts, and Paratexts linked to more than one Work or version.

import type { ChatApi } from "./api";
import { newId } from "./ids";
import { cancelMockTurn, mockTurnEvents, startMockTurn } from "./mock-turns";
import {
    addMockItems,
    deleteMockSession,
    mockItemStatuses,
    requireMockSession
} from "./mock-sessions";
import { resourceKey, type ResourceNode } from "./types";

interface MockVersion {
    id: string;
    label: string;
    paratexts: number[];
}

interface MockWork {
    id: string;
    label: string;
    versions: MockVersion[];
    paratexts: number[];
}

/** Stable ids, so stored conversations still match the data after a reload. */
function guid(n: number): string {
    return `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
}

const PARATEXTS = new Map<number, string>([
    [1001, "Tunnel Runner — manual (EN)"],
    [1002, "Tunnel Runner — box scan"],
    [1003, "Review in Score magazine, 1993/04"],
    [1004, "Tunnel Runner 1.1 — readme.txt"],
    [1005, "Star Courier — manual (CZ)"],
    [1006, "Star Courier — interview with the authors"],
    [1007, "Star Courier — map poster"],
    [1008, "Comparison of 8-bit ports, Excalibur 1994"],
    [1009, "Orchard Keeper — design document"],
    [1010, "Orchard Keeper — cover letter to the publisher"],
    [1011, "Orchard Keeper — release notes 2.0"],
    [1012, "Clockwork Harbour — walkthrough"],
    [1013, "Clockwork Harbour — soundtrack liner notes"],
    [1014, "Programmer's diary, 1991–1992"]
]);

const WORKS: MockWork[] = [
    {
        id: guid(1),
        label: "Tunnel Runner",
        paratexts: [1003, 1014],
        versions: [
            { id: guid(101), label: "Tunnel Runner 1.0 (DOS)", paratexts: [1001, 1002] },
            { id: guid(102), label: "Tunnel Runner 1.1 (DOS)", paratexts: [1001, 1004] },
            { id: guid(103), label: "Tunnel Runner (Amiga)", paratexts: [] }
        ]
    },
    {
        id: guid(2),
        label: "Star Courier",
        paratexts: [1006, 1008],
        versions: [
            { id: guid(201), label: "Star Courier (ZX Spectrum)", paratexts: [1005, 1007] },
            { id: guid(202), label: "Star Courier (Atari 800)", paratexts: [1005, 1008] }
        ]
    },
    {
        id: guid(3),
        label: "Orchard Keeper",
        paratexts: [1009, 1010],
        versions: [
            { id: guid(301), label: "Orchard Keeper 1.0 (Windows)", paratexts: [] },
            { id: guid(302), label: "Orchard Keeper 2.0 (Windows)", paratexts: [1011] }
        ]
    },
    {
        id: guid(4),
        label: "Clockwork Harbour",
        paratexts: [1012, 1013, 1014],
        versions: [{ id: guid(401), label: "Clockwork Harbour (DOS)", paratexts: [1012] }]
    },
    // Works without versions or paratexts, so the list is long enough to need scrolling.
    ...Array.from({ length: 24 }, (_, index) => ({
        id: guid(500 + index),
        label: `Untitled prototype #${index + 1}`,
        paratexts: [],
        versions:
            index % 3 === 0
                ? [
                      {
                          id: guid(5000 + index),
                          label: `Prototype #${index + 1} (DOS)`,
                          paratexts: []
                      }
                  ]
                : []
    }))
];

/** The default list from CHAT_PLAN.md §2.9. The real server sends its own. */
const MOCK_DOCUMENT_TYPES = [
    ".pdf",
    ".docx",
    ".doc",
    ".xlsx",
    ".xls",
    ".pptx",
    ".ppt",
    ".odt",
    ".ods",
    ".odp",
    ".rtf",
    ".html",
    ".htm",
    ".xml",
    ".epub",
    ".txt",
    ".md",
    ".csv",
    ".tsv",
    ".json",
    ".yaml",
    ".yml",
    ".log"
];

function workNode(work: MockWork): ResourceNode {
    const children = [...work.versions.map(versionNode), ...work.paratexts.map(paratextNode)];
    return {
        kind: "work",
        id: work.id,
        label: work.label,
        hasChildren: children.length > 0,
        leafKeys: leafKeys(children)
    };
}

function versionNode(version: MockVersion): ResourceNode {
    return {
        kind: "workVersion",
        id: version.id,
        label: version.label,
        hasChildren: version.paratexts.length > 0,
        leafKeys: leafKeys(version.paratexts.map(paratextNode))
    };
}

function paratextNode(id: number): ResourceNode {
    return {
        kind: "paratext",
        id: String(id),
        label: PARATEXTS.get(id) ?? `#${id}`,
        hasChildren: false
    };
}

function leafKeys(children: ResourceNode[]): string[] | undefined {
    if (children.length === 0) return undefined;
    return [...new Set(children.flatMap((child) => child.leafKeys ?? [resourceKey(child)]))];
}

function childNodes(kind: ResourceNode["kind"], id: string): ResourceNode[] {
    if (kind === "work") {
        const work = WORKS.find((item) => item.id === id);
        return work ? [...work.versions.map(versionNode), ...work.paratexts.map(paratextNode)] : [];
    }
    if (kind === "workVersion") {
        const version = WORKS.flatMap((work) => work.versions).find((item) => item.id === id);
        return version ? version.paratexts.map(paratextNode) : [];
    }
    return [];
}

function leaves(kind: ResourceNode["kind"], id: string, path: string[] = []): ResourceNode[] {
    return childNodes(kind, id).flatMap((node) =>
        node.hasChildren ? leaves(node.kind, node.id, [...path, node.label]) : [{ ...node, path }]
    );
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, ms);
        signal?.addEventListener("abort", () => {
            clearTimeout(timer);
            reject(signal.reason);
        });
    });
}

function search(text: string): ResourceNode[] {
    const needle = text.trim().toLowerCase();
    if (!needle) return WORKS.map(workNode);

    const results: ResourceNode[] = [];
    const seenParatexts = new Set<number>();
    const addParatexts = (ids: number[], path: string[]) => {
        for (const id of ids) {
            if (seenParatexts.has(id) || !PARATEXTS.get(id)?.toLowerCase().includes(needle)) {
                continue;
            }
            seenParatexts.add(id);
            results.push({ ...paratextNode(id), path });
        }
    };
    for (const work of WORKS) {
        if (work.label.toLowerCase().includes(needle))
            results.push({ ...workNode(work), path: [] });
        for (const version of work.versions) {
            if (version.label.toLowerCase().includes(needle)) {
                results.push({ ...versionNode(version), path: [work.label] });
            }
            addParatexts(version.paratexts, [work.label, version.label]);
        }
        addParatexts(work.paratexts, [work.label]);
    }
    return results;
}

export const mockChatApi: ChatApi = {
    async getModel() {
        await delay(100);
        return {
            model: "mock-llama-8b",
            contextWindow: 32768,
            supportsImages: true,
            acceptedDocumentTypes: MOCK_DOCUMENT_TYPES,
            maxDocumentBytes: 50 * 1024 * 1024
        };
    },

    async searchResources(text, signal) {
        await delay(250, signal);
        return search(text);
    },

    async children(kind, id, signal) {
        await delay(400, signal);
        return childNodes(kind, id);
    },

    async descendants(kind, id) {
        await delay(400);
        const seen = new Set<string>();
        return leaves(kind, id).filter((node) => {
            const key = resourceKey(node);
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    },

    async createSession(_conversationId, resources) {
        await delay(300);
        const sessionId = newId();
        // Resources take 5 to 15 seconds, so the chat starts before they are ready.
        addMockItems(
            sessionId,
            resources.map((resource) => ({
                key: resourceKey(resource),
                name: resource.label,
                min: 5000,
                max: 15000
            }))
        );
        return { sessionId, items: mockItemStatuses(sessionId) };
    },

    async deleteSession(sessionId) {
        await delay(100);
        deleteMockSession(sessionId);
    },

    async deleteConversation(_conversationId, _deleteUploads, sessionId) {
        if (sessionId) deleteMockSession(sessionId);
    },

    async addResources(sessionId, resources) {
        await delay(200);
        requireMockSession(sessionId);
        addMockItems(
            sessionId,
            resources.map((resource) => ({
                key: resourceKey(resource),
                name: resource.label,
                min: 5000,
                max: 15000
            }))
        );
        return { items: mockItemStatuses(sessionId) };
    },

    async getSession(sessionId) {
        await delay(150);
        return { items: mockItemStatuses(sessionId) };
    },

    async uploadDocument(sessionId, file, name) {
        // The upload itself: about 1 second for each 5 MB.
        await delay(400 + file.size / 5000);
        requireMockSession(sessionId);
        const documentId = newId();
        addMockItems(sessionId, [{ key: documentId, name, min: 4000, max: 10000 }]);
        return { documentId, status: "processing" as const };
    },

    async startTurn(sessionId, key, request) {
        await delay(200);
        requireMockSession(sessionId);
        return { turnId: startMockTurn(newId(), sessionId, key, request) };
    },

    turnEvents(_sessionId, turnId, after, signal) {
        return mockTurnEvents(turnId, after, signal);
    },

    async cancelTurn(_sessionId, turnId) {
        cancelMockTurn(turnId);
    }
};
