// Mock turn runner for the in-browser API (mock.ts). A real server runs a turn as a job
// that continues when the browser reloads (CHAT_PLAN.md §2.12). The mock does the same with a
// timeline: each turn is a fixed schedule of events, computed from the request and the turn
// id. localStorage keeps the request and the start time, so after a reload (or in another
// tab) the mock replays the events whose time has passed and then continues live.
//
// Words in the prompt select the script:
//
// - "slow": the tool call runs for about 20 s and reports progress.
// - "queue": the turn waits 3 s in the queue first.
// - "error": the turn fails after the first sentence.
// - "not ready": the tool reports that pre-processing is not complete.
// - "drop": the first connection closes after 2.5 s, so the client must reconnect.

import { ApiError } from "$lib/api";
import type { ChatEvent, SequencedEvent, Source, TurnRequest, UserMessage } from "./types";

const STORAGE_KEY = "tms.chat.mock.turns";
/** The mock forgets turns after this time, like the server deletes old event buffers. */
const RETENTION_MS = 24 * 60 * 60 * 1000;
/** Upper bound for one wait, so a cancel from another tab is seen soon. */
const POLL_MS = 500;
const CONTEXT_WINDOW = 32768;
const DROP_AFTER_MS = 2500;

/** Turns whose "drop" connection closed already. In memory: a reload drops again. */
const dropped = new Set<string>();

interface StoredTurn {
    request: TurnRequest;
    startedAt: number;
    sessionId?: string;
    key?: string;
    cancelledAt?: number;
}

interface TimedEvent {
    /** Milliseconds after the start of the turn. */
    at: number;
    event: ChatEvent;
}

function readTurns(): Record<string, StoredTurn> {
    try {
        const turns = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Record<
            string,
            StoredTurn
        >;
        const now = Date.now();
        return Object.fromEntries(
            Object.entries(turns).filter(([, turn]) => now - turn.startedAt < RETENTION_MS)
        );
    } catch {
        return {};
    }
}

function writeTurns(turns: Record<string, StoredTurn>) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(turns));
}

export function startMockTurn(
    turnId: string,
    sessionId: string,
    key: string,
    request: TurnRequest
): string {
    // Image data is large, and localStorage holds about 5 MB. The script needs no image data.
    const messages = request.messages.map((message) =>
        message.role === "user"
            ? {
                  ...message,
                  images: message.images.map((image) => ({ ...image, dataUrl: undefined }))
              }
            : message
    );
    const payload = { ...request, messages };
    const turns = readTurns();
    const existing = Object.entries(turns).find(
        ([, turn]) => turn.sessionId === sessionId && turn.key === key
    );
    if (existing) {
        if (JSON.stringify(existing[1].request) !== JSON.stringify(payload))
            throw new ApiError(
                "The key already has a different payload.",
                409,
                "idempotency_conflict"
            );
        return existing[0];
    }
    for (const [id, turn] of Object.entries(turns)) {
        if (
            turn.sessionId === sessionId &&
            !eventsSoFar(turn, buildSchedule(id, turn.request)).ended
        )
            throw new ApiError("A turn is already in progress.", 409, "turn_in_progress");
    }
    writeTurns({
        ...turns,
        [turnId]: { request: payload, sessionId, key, startedAt: Date.now() }
    });
    return turnId;
}

export function cancelMockTurn(turnId: string): void {
    const turns = readTurns();
    const turn = turns[turnId];
    if (turn && turn.cancelledAt === undefined) {
        writeTurns({ ...turns, [turnId]: { ...turn, cancelledAt: Date.now() } });
    }
}

/** The events of the turn at this moment: the schedule up to now, and a cancel if any. */
function eventsSoFar(turn: StoredTurn, schedule: TimedEvent[]) {
    const now = Date.now();
    const limit = Math.min(now, turn.cancelledAt ?? now) - turn.startedAt;
    const events: SequencedEvent[] = schedule
        .filter((item) => item.at <= limit)
        .map((item, index) => ({ ...item.event, seq: index + 1 }) as SequencedEvent);
    const complete = events.length === schedule.length;
    if (turn.cancelledAt !== undefined && !complete) {
        events.push({ type: "cancelled", seq: events.length + 1 });
    }
    const ended = complete || turn.cancelledAt !== undefined;
    const next = ended ? null : schedule[events.length].at + turn.startedAt;
    return { events, ended, next };
}

export async function* mockTurnEvents(
    turnId: string,
    after: number,
    signal: AbortSignal
): AsyncGenerator<SequencedEvent> {
    let turn = readTurns()[turnId];
    if (!turn) throw new ApiError("The turn does not exist.", 404, "turn_not_found");
    const schedule = buildSchedule(turnId, turn.request);
    const drop = !dropped.has(turnId) && lastPrompt(turn.request).includes("drop");
    let sent = after;

    while (!signal.aborted) {
        turn = readTurns()[turnId] ?? turn;
        const { events, ended, next } = eventsSoFar(turn, schedule);
        for (const event of events.slice(sent)) {
            yield event;
            sent = event.seq;
        }
        if (ended) return;
        if (drop && Date.now() - turn.startedAt > DROP_AFTER_MS) {
            dropped.add(turnId);
            return;
        }
        const wait = Math.max(0, Math.min(POLL_MS, (next ?? 0) - Date.now()));
        await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, wait);
            signal.addEventListener(
                "abort",
                () => {
                    clearTimeout(timer);
                    resolve();
                },
                { once: true }
            );
        });
    }
}

function lastPrompt(request: TurnRequest): string {
    const lastUser = [...request.messages]
        .reverse()
        .find((message): message is UserMessage => message.role === "user");
    return lastUser?.text.toLowerCase() ?? "";
}

/** A small seeded random generator, so every tab computes the same schedule. */
function seededRandom(seed: string): () => number {
    let state = 0;
    for (const char of seed) state = (state * 31 + char.charCodeAt(0)) >>> 0;
    return () => {
        state = (state * 1664525 + 1013904223) >>> 0;
        return state / 2 ** 32;
    };
}

function buildSchedule(turnId: string, request: TurnRequest): TimedEvent[] {
    const random = seededRandom(turnId);
    const schedule: TimedEvent[] = [];
    let time = 0;
    const emit = (event: ChatEvent, delay = 0) => {
        time += delay;
        schedule.push({ at: time, event });
    };
    const stream = (text: string) => {
        for (let index = 0; index < text.length;) {
            const size = 3 + Math.floor(random() * 6);
            emit({ type: "text", delta: text.slice(index, index + size) }, 15);
            index += size;
        }
    };

    const lastUser = [...request.messages]
        .reverse()
        .find((message): message is UserMessage => message.role === "user");
    const prompt = lastPrompt(request);
    const resource = request.resources[0]?.label ?? "the selected resources";

    if (prompt.includes("queue")) emit({ type: "turn", turnId, state: "queued" });
    emit({ type: "turn", turnId, state: "running" }, prompt.includes("queue") ? 3000 : 0);
    time += 400;

    stream(`I will search ${resource} first.\n\n`);
    if (prompt.includes("error")) {
        emit({ type: "error", message: "The model server did not respond (mock error)." }, 500);
        return schedule;
    }

    const toolId = `${turnId}-tool-1`;
    emit({
        type: "tool_call",
        id: toolId,
        name: "search_resources",
        arguments: JSON.stringify({ query: lastUser?.text.slice(0, 60) ?? "", limit: 5 })
    });

    if (prompt.includes("not ready")) {
        emit(
            {
                type: "tool_result",
                id: toolId,
                isError: true,
                content: `"${resource}" is still in pre-processing. Try again in a moment.`
            },
            800
        );
        stream(
            `The search tool cannot use **${resource}** yet, because the server is still preparing it. ` +
                "Ask again in a moment, or ask about a different resource."
        );
        emit(usage(request, 120));
        emit({ type: "done" });
        return schedule;
    }

    const slow = prompt.includes("slow");
    const steps = slow ? 10 : 2;
    for (let step = 1; step <= steps; step++) {
        emit(
            {
                type: "tool_progress",
                id: toolId,
                message: `Searching document ${step} of ${steps}`,
                percent: Math.round((step / steps) * 100)
            },
            slow ? 2000 : 400
        );
    }
    emit({
        type: "tool_result",
        id: toolId,
        isError: false,
        content: JSON.stringify({
            matches: [
                { resource, location: "page 4", score: 0.91 },
                { resource, location: "page 12", score: 0.77 }
            ]
        })
    });

    for (const source of sources(request, resource)) emit({ type: "source", source });
    const answer = answerText(request, resource);
    stream(answer);
    emit(usage(request, answer.length / 4));
    emit({ type: "done" });
    return schedule;
}

function sources(request: TurnRequest, resource: string): Source[] {
    const lastUser = [...request.messages]
        .reverse()
        .find((message): message is UserMessage => message.role === "user");
    const document = lastUser?.documents.find((item) => item.documentId);
    const result: Source[] = [];
    if (document?.documentId) {
        result.push({
            id: "4",
            type: "document",
            confidence: "high",
            title: document.name,
            documentId: document.documentId,
            location: "page 1",
            snippet: "The attached file mentions the release date and the number of disks."
        });
    }
    result.push({
        id: "1",
        type: "resource",
        confidence: "high",
        title: resource,
        resourceKey: request.resources[0]
            ? `${request.resources[0].kind}:${request.resources[0].id}`
            : undefined,
        location: "page 4",
        snippet:
            "The first release shipped on two floppy disks. The manual describes a copy protection based on a code wheel."
    });
    if (request.autonomyLevel !== "strict") {
        result.push({
            id: "2",
            type: "web",
            confidence: "medium",
            title: "Example game history wiki",
            url: "https://example.org/wiki/game-history",
            snippet: "Later ports removed the code wheel and used a manual lookup instead."
        });
    }
    if (request.autonomyLevel === "open") {
        result.push({
            id: "3",
            type: "model",
            confidence: "low",
            title: "Model knowledge"
        });
    }
    return result;
}

function answerText(request: TurnRequest, resource: string): string {
    const web =
        request.autonomyLevel !== "strict"
            ? " Later ports replaced the code wheel with a manual lookup [2]."
            : "";
    const model =
        request.autonomyLevel === "open"
            ? "\n\nCode wheels were common in games of that period [3]."
            : "";
    // Source [4] exists only for a document in the last user message (see sources()).
    const lastUser = [...request.messages]
        .reverse()
        .find((message): message is UserMessage => message.role === "user");
    const hasDocument = lastUser?.documents.some((item) => item.documentId) ?? false;
    const document = hasDocument
        ? "\n\nYour attached file gives the same number of disks [4]."
        : "";
    return `## Summary

The first release of **${resource}** shipped on two floppy disks, and its copy protection used a code wheel [1].${web}${model}${document}

### Findings

- The manual describes the code wheel on *page 4* [1].
- The search found two matches:
  1. page 4, score 0.91
  2. page 12, score 0.77
- ~~The box scan shows a third disk.~~ The box scan shows two disks.

| Item | Location | Confidence |
| --- | --- | --- |
| Code wheel | Manual, page 4 | High |
| Two floppy disks | Manual, page 12 | High |
| Manual lookup in ports | External page | Medium |

> The manual is the most reliable source here, because it is part of the archive.

Next steps:

- [x] Search the selected resources
- [ ] Compare with the box scan

The tool returned the field \`score\` for each match. A raw result looks like this:

\`\`\`json
{ "resource": "${resource}", "location": "page 4", "score": 0.91 }
\`\`\`

---

More context: [example article](https://example.org/article) and an image that the UI must not load: ![cover scan](https://example.org/cover.png). A script link must not work: [click](javascript:alert(1)).`;
}

function usage(request: TurnRequest, completionTokens: number): ChatEvent {
    // About 1,200 tokens for the system prompt and the tool definitions.
    const promptTokens = Math.ceil(JSON.stringify(request.messages).length / 4) + 1200;
    return {
        type: "usage",
        promptTokens,
        completionTokens: Math.ceil(completionTokens),
        contextWindow: CONTEXT_WINDOW
    };
}
