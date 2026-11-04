// Mock chat sessions for the in-browser API (mock.ts). Pre-processing is a timer: each item
// becomes ready some seconds after it was added. localStorage keeps the items, so the state
// survives a reload, like a server session (CHAT_PLAN.md §2.4).
//
// An item whose name contains "fail" fails instead. To test session recovery
// (CHAT_PLAN.md §2.5), delete the localStorage key: the mock then behaves like a server
// that restarted and lost all sessions.

import { ApiError } from "$lib/api";
import type { ItemStatus } from "./types";

const STORAGE_KEY = "tms.chat.mock.sessions";

interface MockItem {
    addedAt: number;
    /** Pre-processing time in milliseconds. */
    duration: number;
    fails: boolean;
}

type MockSessions = Record<string, Record<string, MockItem>>;

function read(): MockSessions {
    try {
        return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as MockSessions;
    } catch {
        return {};
    }
}

function write(sessions: MockSessions) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
}

/** A stable duration from the key, so each item takes its own time. */
function duration(key: string, min: number, max: number): number {
    let hash = 0;
    for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    return min + (hash % (max - min));
}

export function addMockItems(
    sessionId: string,
    items: { key: string; name: string; min: number; max: number }[]
): void {
    const sessions = read();
    const session = sessions[sessionId] ?? {};
    const now = Date.now();
    for (const item of items) {
        session[item.key] ??= {
            addedAt: now,
            duration: duration(item.key, item.min, item.max),
            fails: item.name.toLowerCase().includes("fail")
        };
    }
    write({ ...sessions, [sessionId]: session });
}

/** Throws the 404 that a real server returns for an unknown session. */
export function requireMockSession(sessionId: string): void {
    if (!read()[sessionId]) {
        throw new ApiError("The session does not exist.", 404, "session_not_found");
    }
}

export function mockItemStatuses(sessionId: string): ItemStatus[] {
    requireMockSession(sessionId);
    const session = read()[sessionId];
    const now = Date.now();
    return Object.entries(session).map(([key, item]) => {
        if (now - item.addedAt < item.duration) return { key, status: "processing" };
        return item.fails
            ? { key, status: "failed", error: "The file could not be read (mock failure)." }
            : { key, status: "ready" };
    });
}

export function deleteMockSession(sessionId: string): void {
    const sessions = read();
    delete sessions[sessionId];
    write(sessions);
}
