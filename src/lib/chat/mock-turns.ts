// Mock turn runner for the in-browser API (mock.ts). It plays a script of events with
// timers, like a server job (CHAT_PLAN.md §2.12). Words in the prompt select the script:
//
// - "slow": the tool call runs for about 20 s and reports progress.
// - "queue": the turn waits 3 s in the queue first.
// - "error": the turn fails after the first sentence.
// - "not ready": the tool reports that pre-processing is not complete.

import { newId } from "./ids";
import type { ChatEvent, SequencedEvent, Source, TurnRequest, UserMessage } from "./types";

interface MockTurn {
    events: SequencedEvent[];
    ended: boolean;
    controller: AbortController;
    /** Wakes the readers that wait for the next event. */
    wake: (() => void)[];
}

const turns = new Map<string, MockTurn>();

const CONTEXT_WINDOW = 32768;

export function startMockTurn(request: TurnRequest): string {
    const turnId = newId();
    const turn: MockTurn = {
        events: [],
        ended: false,
        controller: new AbortController(),
        wake: []
    };
    turns.set(turnId, turn);
    play(turn, turnId, request).finally(() => {
        turn.ended = true;
        notify(turn);
    });
    return turnId;
}

export function cancelMockTurn(turnId: string): void {
    turns.get(turnId)?.controller.abort();
}

export async function* mockTurnEvents(
    turnId: string,
    after: number,
    signal: AbortSignal
): AsyncGenerator<SequencedEvent> {
    const turn = turns.get(turnId);
    if (!turn) throw new Error("The turn does not exist.");
    let next = after;
    while (!signal.aborted) {
        const pending = turn.events.filter((event) => event.seq > next);
        for (const event of pending) {
            yield event;
            next = event.seq;
        }
        if (turn.ended) return;
        await new Promise<void>((resolve) => {
            turn.wake.push(resolve);
            signal.addEventListener("abort", () => resolve(), { once: true });
        });
    }
}

function notify(turn: MockTurn) {
    const wake = turn.wake;
    turn.wake = [];
    wake.forEach((resolve) => resolve());
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        if (signal.aborted) return reject(signal.reason);
        const timer = setTimeout(resolve, ms);
        signal.addEventListener(
            "abort",
            () => {
                clearTimeout(timer);
                reject(signal.reason);
            },
            { once: true }
        );
    });
}

async function play(turn: MockTurn, turnId: string, request: TurnRequest): Promise<void> {
    const signal = turn.controller.signal;
    const emit = (event: ChatEvent) => {
        turn.events.push({ ...event, seq: turn.events.length + 1 } as SequencedEvent);
        notify(turn);
    };
    const stream = async (text: string) => {
        for (let index = 0; index < text.length;) {
            const size = 3 + Math.floor(Math.random() * 6);
            emit({ type: "text", delta: text.slice(index, index + size) });
            index += size;
            await sleep(15, signal);
        }
    };

    const lastUser = [...request.messages]
        .reverse()
        .find((message): message is UserMessage => message.role === "user");
    const prompt = lastUser?.text.toLowerCase() ?? "";
    const resource = request.resources[0]?.label ?? "the selected resources";

    try {
        if (prompt.includes("queue")) {
            emit({ type: "turn", turnId, state: "queued" });
            await sleep(3000, signal);
        }
        emit({ type: "turn", turnId, state: "running" });
        await sleep(400, signal);

        await stream(`I will search ${resource} first.\n\n`);
        if (prompt.includes("error")) {
            await sleep(500, signal);
            emit({ type: "error", message: "The model server did not respond (mock error)." });
            return;
        }

        const toolId = newId();
        emit({
            type: "tool_call",
            id: toolId,
            name: "search_resources",
            arguments: JSON.stringify({ query: lastUser?.text.slice(0, 60) ?? "", limit: 5 })
        });

        if (prompt.includes("not ready")) {
            await sleep(800, signal);
            emit({
                type: "tool_result",
                id: toolId,
                isError: true,
                content: `"${resource}" is still in pre-processing. Try again in a moment.`
            });
            await stream(
                `The search tool cannot use **${resource}** yet, because the server is still preparing it. ` +
                    "Ask again in a moment, or ask about a different resource."
            );
            emit(usage(request, 120));
            emit({ type: "done" });
            return;
        }

        const slow = prompt.includes("slow");
        const steps = slow ? 10 : 2;
        for (let step = 1; step <= steps; step++) {
            await sleep(slow ? 2000 : 400, signal);
            emit({
                type: "tool_progress",
                id: toolId,
                message: `Searching document ${step} of ${steps}`,
                percent: Math.round((step / steps) * 100)
            });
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
        await stream(answer);
        emit(usage(request, answer.length / 4));
        emit({ type: "done" });
    } catch {
        // Cancelled: the turn ends without more events.
    }
}

function sources(request: TurnRequest, resource: string): Source[] {
    const result: Source[] = [
        {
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
        }
    ];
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
    return `## Summary

The first release of **${resource}** shipped on two floppy disks, and its copy protection used a code wheel [1].${web}${model}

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
