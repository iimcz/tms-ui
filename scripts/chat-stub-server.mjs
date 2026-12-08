// A small HTTP server that implements the /api/chat contract (CHAT_PLAN.md §4). Use it to
// test the HTTP client of the Assistant before tms-backend has the endpoints, and as a
// reference for the wire format. It has no dependencies and keeps all data in memory.
//
// Run:   npm run chat-stub            (listens on http://localhost:5240)
// UI:    PUBLIC_CHAT_MOCK=false API_URL=http://localhost:5240 npm run dev
//
// The stub does not check the bearer token. Words in the prompt select the script, like the
// in-browser mock: "slow" (20 s tool), "error", "drop" (closes the first event stream after
// 2.5 s). DELETE /api/chat/stub/sessions forgets all sessions, like a server restart.

import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

const PORT = Number(process.env.PORT ?? 5240);
const CONTEXT_WINDOW = 32768;
const KEEP_ALIVE_MS = 15000;

const WORKS = [
    {
        id: guid(1),
        label: "Tunnel Runner",
        versions: [{ id: guid(101), label: "Tunnel Runner 1.0 (DOS)", paratexts: [1001] }],
        paratexts: [1003]
    },
    {
        id: guid(2),
        label: "Star Courier",
        versions: [{ id: guid(201), label: "Star Courier (ZX Spectrum)", paratexts: [1005] }],
        paratexts: []
    }
];
const PARATEXTS = new Map([
    [1001, "Tunnel Runner — manual (EN)"],
    [1003, "Review in Score magazine, 1993/04"],
    [1005, "Star Courier — manual (CZ)"]
]);

/** sessionId → { items: Map<key, { addedAt, name }>, turns: Map<turnId, Turn> } */
const sessions = new Map();
const documents = new Map();
const deletedConversations = new Set();

function guid(n) {
    return `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
}

function json(res, status, body) {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(body === undefined ? undefined : JSON.stringify(body));
}

function notFound(res, code, message) {
    json(res, 404, { code, message });
}

async function readBody(req) {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    return Buffer.concat(chunks);
}

function itemStatuses(session) {
    const now = Date.now();
    return [...session.items].map(([key, item]) => {
        if (now - item.addedAt < 5000) return { key, status: "processing" };
        return item.name.toLowerCase().includes("fail")
            ? { key, status: "failed", error: "The file could not be read (stub failure)." }
            : { key, status: "ready" };
    });
}

function addItems(session, items) {
    for (const item of items) {
        if (!session.items.has(item.key))
            session.items.set(item.key, { addedAt: Date.now(), name: item.name });
    }
}

// ---- Resources ------------------------------------------------------------------------

function workNode(work) {
    const children = [...work.versions.map(versionNode), ...work.paratexts.map(paratextNode)];
    return {
        kind: "work",
        id: work.id,
        label: work.label,
        hasChildren: children.length > 0,
        leafKeys: leafKeys(children)
    };
}

function versionNode(version) {
    return {
        kind: "workVersion",
        id: version.id,
        label: version.label,
        hasChildren: version.paratexts.length > 0,
        leafKeys: leafKeys(version.paratexts.map(paratextNode))
    };
}

function paratextNode(id) {
    return { kind: "paratext", id: String(id), label: PARATEXTS.get(id), hasChildren: false };
}

function resourceKey(node) {
    return `${node.kind}:${node.id}`;
}

function leafKeys(children) {
    if (children.length === 0) return undefined;
    return [...new Set(children.flatMap((child) => child.leafKeys ?? [resourceKey(child)]))];
}

function childNodes(kind, id) {
    if (kind === "work") {
        const work = WORKS.find((item) => item.id === id);
        if (!work) return [];
        return [...work.versions.map(versionNode), ...work.paratexts.map(paratextNode)];
    }
    if (kind === "workVersion") {
        const version = WORKS.flatMap((work) => work.versions).find((item) => item.id === id);
        return version ? version.paratexts.map(paratextNode) : [];
    }
    return [];
}

function leaves(kind, id, path = []) {
    return childNodes(kind, id).flatMap((node) =>
        node.hasChildren ? leaves(node.kind, node.id, [...path, node.label]) : [{ ...node, path }]
    );
}

function resources(query) {
    const kind = query.get("parentKind");
    const id = query.get("parentId");
    if (kind || id) {
        if (query.get("descendants") !== "true") return childNodes(kind, id);
        const seen = new Set();
        return leaves(kind, id).filter((node) => {
            const key = resourceKey(node);
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    }

    const search = query.get("search")?.toLowerCase();
    if (search) {
        return WORKS.filter((work) => work.label.toLowerCase().includes(search)).map((work) => ({
            ...workNode(work),
            path: []
        }));
    }
    return WORKS.map(workNode);
}

// ---- Turns ----------------------------------------------------------------------------

/** A turn is a job: events go to a buffer, and readers replay and follow it (§2.12). */
function startTurn(request) {
    const turn = {
        id: randomUUID(),
        events: [],
        ended: false,
        cancelled: false,
        readers: new Set(),
        dropped: false
    };
    const prompt =
        [...request.messages]
            .reverse()
            .find((m) => m.role === "user")
            ?.text.toLowerCase() ?? "";
    turn.drop = prompt.includes("drop");

    const emit = (type, data = {}) => {
        if (turn.ended) return;
        const event = { seq: turn.events.length + 1, type, data };
        turn.events.push(event);
        for (const reader of turn.readers) reader(event);
        if (type === "done" || type === "error" || type === "cancelled") turn.ended = true;
    };
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    (async () => {
        emit("turn", { turnId: turn.id, state: "running" });
        const stream = async (text) => {
            for (let i = 0; i < text.length && !turn.cancelled; i += 6) {
                emit("text", { delta: text.slice(i, i + 6) });
                await sleep(20);
            }
        };
        await stream("I will search the selected resources.\n\n");
        if (prompt.includes("error"))
            return emit("error", {
                message: "The model server did not respond (stub error).",
                code: "model_unavailable"
            });

        const toolId = randomUUID();
        emit("tool_call", {
            id: toolId,
            name: "search_resources",
            arguments: JSON.stringify({ query: prompt.slice(0, 40) })
        });
        const steps = prompt.includes("slow") ? 10 : 2;
        for (let step = 1; step <= steps && !turn.cancelled; step++) {
            await sleep(prompt.includes("slow") ? 2000 : 300);
            emit("tool_progress", {
                id: toolId,
                message: `Searching document ${step} of ${steps}`,
                percent: Math.round((step / steps) * 100)
            });
        }
        if (turn.cancelled) return;
        emit("tool_result", {
            id: toolId,
            content: JSON.stringify({ matches: 2 }),
            isError: false
        });
        const documentId = request.messages.at(-1)?.documents?.[0]?.documentId;
        const document = documents.get(documentId);
        emit("source", {
            id: "1",
            type: document ? "document" : "resource",
            confidence: "high",
            title: document?.title ?? request.resources[0]?.label ?? "Resource",
            documentId: document?.documentId,
            origin: document?.origin,
            location: "page 4",
            snippet: "Two floppy disks."
        });
        if (request.autonomyLevel !== "strict") {
            emit("source", {
                id: "2",
                type: "web",
                confidence: "medium",
                title: "Example page",
                url: "https://example.org/history"
            });
        }
        await stream(
            "## Answer\n\nThe first release shipped on **two disks** [1].\n\n| Item | Value |\n| --- | --- |\n| Disks | 2 |\n"
        );
        if (turn.cancelled) return;
        emit("usage", {
            promptTokens: Math.ceil(JSON.stringify(request.messages).length / 4) + 1200,
            completionTokens: 60,
            contextWindow: CONTEXT_WINDOW
        });
        emit("done");
    })();
    turn.cancel = () => {
        turn.cancelled = true;
        emit("cancelled");
    };
    return turn;
}

function streamEvents(req, res, turn, after) {
    res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
        // nginx: do not buffer the stream (CHAT_PLAN.md §4).
        "X-Accel-Buffering": "no"
    });
    const write = (event) => {
        res.write(
            `id: ${event.seq}\nevent: ${event.type}\ndata: ${JSON.stringify(event.data)}\n\n`
        );
        if (event.type === "done" || event.type === "error" || event.type === "cancelled") close();
    };
    const keepAlive = setInterval(() => res.write(": keep-alive\n\n"), KEEP_ALIVE_MS);
    const dropTimer =
        turn.drop && !turn.dropped
            ? setTimeout(() => {
                  turn.dropped = true;
                  close();
              }, 2500)
            : null;
    const close = () => {
        clearInterval(keepAlive);
        if (dropTimer) clearTimeout(dropTimer);
        turn.readers.delete(write);
        res.end();
    };
    req.on("close", close);
    for (const event of turn.events) if (event.seq > after) write(event);
    if (turn.ended) return close();
    turn.readers.add(write);
}

// ---- Router ---------------------------------------------------------------------------

const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const parts = url.pathname.split("/").filter(Boolean); // api, chat, ...
    console.log(req.method, url.pathname + url.search);
    if (parts[0] !== "api" || parts[1] !== "chat")
        return notFound(res, "not_found", "Unknown path.");
    const [, , area, sessionId, sub, turnId, action] = parts;

    try {
        if (req.method === "GET" && area === "model") {
            return json(res, 200, {
                model: "stub-model",
                contextWindow: CONTEXT_WINDOW,
                supportsImages: true,
                acceptedDocumentTypes: [
                    ".txt",
                    ".md",
                    ".csv",
                    ".tsv",
                    ".pdf",
                    ".docx",
                    ".html",
                    ".htm",
                    ".xlsx"
                ],
                maxDocumentBytes: 20 * 1024 * 1024
            });
        }
        if (req.method === "GET" && area === "resources")
            return json(res, 200, resources(url.searchParams));
        if (req.method === "GET" && area === "documents") {
            const document = documents.get(sessionId);
            if (!document) return notFound(res, "document_not_found", "Document not found.");
            const { content, ...metadata } = document;
            delete metadata.conversationId;
            if (sub === "content") {
                res.writeHead(200, { "Content-Type": metadata.mediaType });
                return res.end(content);
            }
            return json(res, 200, metadata);
        }
        if (req.method === "DELETE" && area === "conversations") {
            deletedConversations.add(sessionId);
            for (const [id, session] of sessions) {
                if (session.conversationId !== sessionId) continue;
                for (const turn of session.turns.values()) turn.cancel();
                sessions.delete(id);
            }
            if (url.searchParams.get("deleteUploads") === "true") {
                for (const [id, document] of documents) {
                    if (document.conversationId === sessionId) documents.delete(id);
                }
            }
            return json(res, 202, {});
        }
        if (req.method === "DELETE" && area === "stub" && sessionId === "sessions") {
            sessions.clear();
            return json(res, 204);
        }
        if (area !== "sessions") return notFound(res, "not_found", "Unknown path.");

        if (req.method === "POST" && !sessionId) {
            const { conversationId, resources: refs } = JSON.parse(
                (await readBody(req)).toString()
            );
            if (deletedConversations.has(conversationId))
                return notFound(res, "conversation_not_found", "Chat conversation not found.");
            const session = {
                conversationId,
                items: new Map(),
                turns: new Map(),
                submissions: new Map()
            };
            addItems(
                session,
                refs.map((ref) => ({ key: `${ref.kind}:${ref.id}`, name: ref.label }))
            );
            addItems(
                session,
                [...documents.values()]
                    .filter((document) => document.conversationId === conversationId)
                    .map((document) => ({
                        key: document.documentId,
                        name: document.originalFilename
                    }))
            );
            const id = randomUUID();
            sessions.set(id, session);
            return json(res, 201, { sessionId: id, items: itemStatuses(session) });
        }

        const session = sessions.get(sessionId);
        if (!session) return notFound(res, "session_not_found", "The session does not exist.");

        if (!sub) {
            if (req.method === "GET") return json(res, 200, { items: itemStatuses(session) });
            if (req.method === "DELETE") {
                for (const turn of session.turns.values()) turn.cancel();
                sessions.delete(sessionId);
                return json(res, 204);
            }
        }
        if (req.method === "POST" && sub === "resources") {
            const { resources: refs } = JSON.parse((await readBody(req)).toString());
            addItems(
                session,
                refs.map((ref) => ({ key: `${ref.kind}:${ref.id}`, name: ref.label }))
            );
            return json(res, 202, { items: itemStatuses(session) });
        }
        if (req.method === "POST" && sub === "documents") {
            const body = (await readBody(req)).toString("latin1");
            const name = /filename="([^"]*)"/.exec(body)?.[1] ?? "document";
            const documentId = randomUUID();
            if (deletedConversations.has(session.conversationId))
                return notFound(res, "session_not_found", "The session does not exist.");
            const mediaType =
                /\r\nContent-Type: ([^\r\n]+)/i.exec(body)?.[1] ?? "application/octet-stream";
            const content = Buffer.from(
                body.slice(body.indexOf("\r\n\r\n") + 4, body.lastIndexOf("\r\n--")),
                "latin1"
            );
            documents.set(documentId, {
                documentId,
                originalFilename: name,
                title: `[User upload] ${name}`,
                mediaType,
                origin: "user_upload",
                conversationId: session.conversationId,
                status: "ready",
                content
            });
            addItems(session, [{ key: documentId, name }]);
            return json(res, 202, { documentId, status: "processing" });
        }
        if (sub === "turns") {
            if (req.method === "POST" && !turnId) {
                const request = JSON.parse((await readBody(req)).toString());
                if (!sessions.has(sessionId))
                    return notFound(res, "session_not_found", "The session does not exist.");
                const key = req.headers["idempotency-key"];
                if (!key)
                    return json(res, 400, {
                        code: "invalid_idempotency_key",
                        message: "Idempotency-Key is required."
                    });
                const existing = session.submissions.get(key);
                if (existing) {
                    if (!isDeepStrictEqual(existing.request, request))
                        return json(res, 409, {
                            code: "idempotency_conflict",
                            message: "The key already has a different payload."
                        });
                    return json(res, 202, { turnId: existing.turnId });
                }
                if ([...session.turns.values()].some((active) => !active.ended))
                    return json(res, 409, {
                        code: "turn_in_progress",
                        message: "A turn is already in progress."
                    });
                const turn = startTurn(request);
                session.turns.set(turn.id, turn);
                session.submissions.set(key, { turnId: turn.id, request });
                if (request.messages.at(-1)?.text?.toLowerCase().includes("drop start"))
                    return res.destroy();
                return json(res, 202, { turnId: turn.id });
            }
            const turn = session.turns.get(turnId);
            if (!turn) return notFound(res, "turn_not_found", "The turn does not exist.");
            if (req.method === "GET" && action === "events") {
                return streamEvents(req, res, turn, Number(url.searchParams.get("after") ?? 0));
            }
            if (req.method === "POST" && action === "cancel") {
                turn.cancel();
                return json(res, 202, {});
            }
        }
        return notFound(res, "not_found", "Unknown path.");
    } catch (e) {
        json(res, 500, { message: e instanceof Error ? e.message : String(e) });
    }
});

server.listen(PORT, () => console.log(`Chat stub server on http://localhost:${PORT}`));
