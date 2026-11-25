# TMS Assistant (AI chat) — Feature Plan

Date: 2026-11-04
Scope: `tms-ui` only. See `../tms-backend/CHAT_MCP_PLAN.md` for changes to the original
backend contract in §4.

## Terms

- **Conversation**: the client record. It holds the name, the resources and the history.
  It lives in IndexedDB.
- **Chat session**: the server workspace for one conversation. It holds the pre-processed
  resources and documents. It holds no history.
- **Resource**: a Work, a Work version or a Paratext from the archive system (mas-asec).
- **Document**: a file that the user uploads in the composer.
- **Turn**: one user message and the full assistant answer, with all tool calls. A turn can
  run for a long time (§2.12).
- **Autonomy level**: the set of knowledge sources that the agent can use (§2.10).
- **Source**: the origin of a part of an answer: a document, a resource, a web page or the
  model training data (§2.11).

## 1. Goals

- The user can talk to the system in natural language.
- The user has a list of conversations and can open any of them again.
- A new conversation has a name, a set of resources and an autonomy level.
- Answers show their sources, with a link and a confidence level.
- A turn can run for 10 minutes or more. The user can leave the page and come back.
- The user can add resources and documents later, to one message or to the conversation.
- The user can send text, images and documents. Resources and documents go through
  pre-processing on the server.
- The server supplies the tools and skills. The user cannot add tools, skills or MCPs.
- The client stores the chat history (v1).
- The UI shows how much of the model context the conversation uses.

Non-goals for v1: server-side history, sharing conversations, per-user token limits,
user-defined tools, removal of base resources from a conversation, message editing and
branches, answer feedback, LaTeX.

## 2. Key design decisions

### 2.1 The browser talks to tms-backend, not to llama.cpp

The UI calls `/api/chat/*` on tms-backend. tms-backend calls the OpenAI-compatible
endpoint and the archive system. Reasons:

- The tools run on the server. Only the server can run the tool loop.
- The LLM endpoint has no TMS auth. tms-backend applies the JWT and the Administrator role.
- llama.cpp can change to a different engine. The UI does not see the change.
- The browser cannot reach the LLM port or mas-asec directly without CORS changes.

### 2.2 tms-backend streams a small TMS event protocol, not raw OpenAI chunks

The server runs tool calls between model calls. Raw OpenAI chunks cannot show these steps.
tms-backend sends Server-Sent Events with these types:

| Event           | Data                                                | Meaning                                                        |
| --------------- | --------------------------------------------------- | -------------------------------------------------------------- |
| `turn`          | `{ turnId, state: "queued" \| "running" }`          | First event. The state changes when the server starts the turn |
| `text`          | `{ delta }`                                         | Part of the assistant answer                                   |
| `source`        | `Source` (§2.11)                                    | A source that the answer cites                                 |
| `tool_call`     | `{ id, name, arguments }`                           | The model starts a tool call                                   |
| `tool_progress` | `{ id, message, percent? }`                         | A long tool call reports progress                              |
| `tool_result`   | `{ id, content, isError }`                          | The server completed the tool call                             |
| `usage`         | `{ promptTokens, completionTokens, contextWindow }` | Token use of the last model call                               |
| `error`         | `{ message, code }`                                 | The turn failed                                                |
| `done`          | `{}`                                                | The turn is complete                                           |
| `cancelled`     | `{}`                                                | The turn stopped after a cancel request                        |

Each event has an SSE `id:` field with a sequence number. The client uses it to reconnect
(§2.12).

The client stores tool calls and tool results in the history. The next request sends them
back. Without this, the model loses the tool results on the next turn.

### 2.3 History on the client, pre-processed data on the server

- The client sends the full history on each turn. The server keeps no history.
- The server keeps a chat session for each conversation. The chat session holds the
  pre-processed resources and documents, because the MCP tools need them.
- The client keeps the resource references and the original document files. If the server
  loses a chat session (restart, cleanup), the client creates it again from this data. See
  §2.5.

Use IndexedDB, not localStorage:

- localStorage has a limit of approximately 5 MB. One image or document can fill it.
- IndexedDB stores `Blob` values directly and has a much larger quota.
- Each record is written separately, so a write does not rewrite all conversations.

Use one database for each user: `tms.chat.<sub>` (`sub` from the access token). Many
administrators can use the same browser. Logout keeps the database. The history comes back
when the same user signs in again in the same browser.

### 2.4 Pre-processing does not block the chat

Pre-processing takes tens of seconds. Only some MCP tool calls need its output. Thus:

- The user can send a message while resources or documents are in pre-processing.
- Each resource and document shows a status: Processing, Ready, Failed.
- If a tool needs data that is not ready, the server tells the model. The tool result says
  "not ready", and the model tells the user. This is server logic; the UI shows the tool
  step as usual.
- The UI gets the status changes by polling `GET /api/chat/sessions/{id}` every 3 s while
  an item is in pre-processing. A status stream can replace polling later.

UI effort for this is small: status chips and one polling loop. The fallback is a
synchronous upload, which only removes the polling loop. Keep the non-blocking design.

Images do not go through pre-processing. The browser downscales them (longest side
1536 px, JPEG/WebP) before storage. They go to the model as `image_url` content parts. They
need a multimodal model (llama.cpp with `--mmproj`). The UI disables image attachments when
the model reports no image support (§4).

### 2.5 Lost chat session recovery

If a request returns `404` with code `session_not_found`:

1. Create a new chat session with the conversation resources (base and pinned).
2. Upload the documents of the conversation again from IndexedDB.
3. Save the new session id in the conversation.
4. Send the failed turn again.

The user sees a short notice ("Preparing resources again"). Per-message resources are
part of the message history, so step 1 also sends them.

Implementation (`session.ts`):

- `withSession()` wraps each call that needs a session: turn start, document upload, adding
  resources. On `session_not_found` it recovers and runs the call once more.
- The status polling (§2.4) also starts a recovery when the session is gone, so a reload
  recovers before the user sends anything.
- The server gives the uploaded documents new ids. The client replaces the ids in the
  stored messages and in the pinned documents.
- Recovery runs once per conversation, also when more calls fail at the same time.
- A turn that ran in the lost session cannot continue. It shows as "lost" with Retry (§2.12).
- The 404 for an unknown turn has the code `turn_not_found`, so the client can tell the two
  cases apart.

### 2.6 Context usage indicator

- Source of truth: the last `usage` event. Used = `promptTokens + completionTokens`.
- Context window: from `GET /api/chat/model`. llama.cpp reports it in `/props` (`n_ctx`).
  This is not standard OpenAI, so tms-backend reads it and returns it.
- Draft estimate: before send, add an estimate for the draft text (characters / 4) and the
  images. The server decides how much of a document goes into the context, so the estimate
  cannot include documents. Mark the value as approximate.
- Show a ring or bar in the conversation header with a tooltip `12,345 / 32,768 tokens`.
- Thresholds: neutral below 70 %, warning from 70 %, error from 90 %.
- If the estimate is more than the window: disable Send. Show a "Start a new conversation
  with the same resources" action. Do not trim the history silently in v1.

### 2.7 Resource tree

Source: mas-asec. The data model there:

- A Work has many Work versions. A Work version belongs to one Work. Both have Guid ids.
- A Paratext is a CollectiveAccess record with an integer id. A Paratext links to a Work or
  to a Work version (`contextualized_by`). One Paratext can link to many Works and versions.

Tree shape:

```
Work
├── Work version
│   └── Paratext            (linked to the version)
├── Work version
└── Paratext                (linked to the work)
```

- Use a custom tree (`ResourceTree.svelte`, `selection.svelte.ts`), not the Skeleton
  `TreeView`. The Zag checkbox model computes a branch state from its loaded children. It
  cannot check a branch whose children are not loaded, and the cascade needs that.
- Show different icons for Work, Work version and Paratext. Show the versions first.
- Load the children of a node only when the user expands it.
- Search box above the tree. Search goes to the backend. Search results show as a flat list
  of any kind, each with its path.
- A selection panel next to the tree shows the selected items as removable chips.

Selection (cascade):

- If the user checks a node, all its descendants are checked. A parent with some checked
  descendants shows the indeterminate state.
- If all children of a node are checked, store only the node, with
  `includeDescendants: true`. The children are not always loaded, so the server expands
  the reference. Children that the archive adds later are included too.
- Otherwise store the checked descendants one by one.
- Unchecking a node inside a checked parent replaces the parent with the siblings along
  the path.

Duplicate Paratexts:

- The same Paratext can show in more than one place in the tree. Expanded state is kept by
  tree position (`work:<id>/workVersion:<id>/paratext:<id>`).
- Checked state is kept by resource key (`paratext:<id>`). A node is checked when a
  selected reference covers its key: the reference itself, or a loaded descendant of it.
  Thus a Paratext shows the same state in each place.
- Unchecking a Paratext removes it from every reference that covers it. The selection
  contains each Paratext once.

Each stored resource is `{ kind, id, label, path, includeDescendants }`. The label and path
let the UI show the resource without a call to the archive.

### 2.8 Resources added after creation

A resource or a document can have one of two scopes:

- **Message**: the item goes with one message only. This is the default, like a file
  attachment.
- **Conversation** (pinned): the item goes with all later turns.

Implementation:

- The composer has an "Add resource" button. It opens the same tree as the new
  conversation dialog, in a popover or a dialog.
- Each composer chip (resource or document) has a pin toggle.
- When the user sends, pinned items go into `conversation.resources` or
  `conversation.documents`. Unpinned items go into `message.resources` or
  `message.documents`.
- A pinned item that was added later can be unpinned. Base resources from the dialog stay
  fixed in v1.
- Both scopes need server pre-processing, so the server receives all items when they are
  added. The scope only changes what the client sends with each turn.

Extra effort for the pin option over message scope only: approximately half a day. The work
is a pin toggle, one more list on the conversation, and a "Pinned" group in the header
popover. The data model and the server calls are the same for both scopes.

### 2.9 Documents

Accept all files that contain text:

- PDF
- Office: DOCX, DOC, XLSX, XLS, PPTX, PPT, ODT, ODS, ODP, RTF
- Web and markup: HTML, HTM, XML, EPUB
- Plain text: TXT, MD, CSV, TSV, JSON, YAML, LOG

The server is the authority. `GET /api/chat/model` returns `acceptedDocumentTypes` and
`maxDocumentBytes`. The UI uses that list for the file picker `accept` value and for a
check before upload. The list above is the mock default.

### 2.10 Autonomy levels

The agent gets knowledge from three source types. Each type has a confidence level:

| Source type                                                   | Confidence |
| ------------------------------------------------------------- | ---------- |
| Documents and resources of the conversation (through the RAG) | High       |
| Internet                                                      | Medium     |
| Model training data                                           | Low        |

The autonomy level selects which source types the agent can use:

| Level | Name     | Source types                                                                        |
| ----- | -------- | ----------------------------------------------------------------------------------- |
| 1     | Strict   | Documents and resources only. If they do not contain the answer, the agent says so. |
| 2     | Balanced | Documents, resources and the internet.                                              |
| 3     | Open     | All source types, including the training data.                                      |

- The user selects the level in the new conversation dialog. Default: Balanced.
- Each option shows a short description and the source types with their confidence badges.
- The header shows the level as a badge. The user can change it from the header. The new
  level applies from the next turn. Earlier answers keep their sources.
- The client sends the level with each turn. The level selects two things on the server:
  the system prompt and the set of available tools. It has no other effect. The UI does
  not filter answers.

### 2.11 Sources and citations

The server sends a `source` event for each cited source:

```ts
interface Source {
    id: string; // unique in the turn, for example "1"
    type: "document" | "resource" | "web" | "model";
    confidence: "high" | "medium" | "low";
    title: string;
    url?: string; // web pages only in v1
    documentId?: string; // uploaded documents
    resourceKey?: string; // "work:<id>", "paratext:<id>", ...
    location?: string; // "page 4", "section 2.1"
    snippet?: string; // the cited text
}
```

- The answer text has markers `[1]`, `[2]`. The Markdown renderer changes them to small
  superscript buttons. A click scrolls to the source and highlights it.
- Below each assistant message, a "Sources" list shows each source with its type icon, its
  confidence badge (high: success, medium: warning, low: error colors), the title, the
  location and the snippet (collapsed).
- Links:
    - Web: open the `url` in a new tab with `rel="noopener noreferrer"`.
    - Document: open the original file from IndexedDB (the client has it).
    - Resource: show the label and path only. The archive pages are often not accessible
      from the chat machine. Links to them are a future improvement (§10).
- Allow only `http:` and `https:` URLs. Show other URLs as text.
- Training data has no link. The UI shows "Model knowledge — not verified".
- A message without any source shows no list.

### 2.12 Long-running turns

Some tool calls take 10 minutes or more. One HTTP stream for that time is not reliable:
the user can close the tab, the laptop can sleep, a proxy can close the connection. Thus
the server runs each turn as a background job, separate from the HTTP connection.

Server side (for later):

- `POST .../turns` starts a turn and returns a `turnId` at once.
- The server keeps the events of each turn in a buffer, with sequence numbers.
- The client reads the events with `GET .../turns/{turnId}/events?after=<seq>`. This
  replays the events after `seq` and then streams live events.
- The server keeps the buffer of a completed turn for a configurable time, for example
  24 hours. Then it deletes the buffer. The client has the result in its history by then.
- `POST .../turns/{turnId}/cancel` stops the turn. The event stream then ends with a
  `cancelled` event, so a tab that did not send the cancel also sees the stop.
- The server can queue turns when resources are limited. The `turn` event reports
  `queued`, then `running`.

Client side:

- The assistant message stores `turnId` and `lastEventSeq`. The client writes each event to
  IndexedDB as it arrives, so a reload loses nothing.
- When the app opens a conversation with an unfinished turn, it reconnects with
  `after=lastEventSeq`.
- If the connection drops, the client reconnects with backoff (1 s, 2 s, 5 s, then 10 s).
- If the server returns `404` for the turn, the message gets the status "lost", with a
  Retry button.
- One running turn per conversation. Send is disabled in that conversation while a turn
  runs. The user can use other conversations at the same time.
- Stop calls cancel, also from a tab that does not follow the turn. The partial answer
  stays with the status "stopped".
- On logout the client stops following without a cancel. The server job continues, and the
  client follows it again after the next sign-in.

UI:

- A running tool step shows the elapsed time and the last `tool_progress` message (and a
  progress bar if `percent` is present).
- A queued turn shows "Waiting for the server".
- The conversation list shows a spinner next to conversations with a running turn.
- When a turn completes and the tab is hidden, show a browser notification. Ask for the
  permission the first time a turn runs longer than 1 minute.

Chat sessions have no fixed time limit. The server deletes idle chat sessions only when it
needs the resources. Recovery (§2.5) handles this case.

### 2.13 Markdown rendering

Models write most answers in Markdown. The UI must render it well, also while the answer
streams.

Library and features:

- Use `marked` with GitHub-flavored Markdown: headings, lists, task lists, tables, block
  quotes, strikethrough, inline code, code blocks, links and horizontal rules.
- Sanitize the HTML output with `DOMPurify` before `{@html}`. Model output and tool results
  can contain any text, also text from web pages.
- Code blocks and inline code: plain monospace text, no highlighting. The agent is not
  expected to write code. Highlighting and a Copy button are a future improvement (§10).
- Tables: in a container with horizontal scroll, so wide tables do not break the layout.
- Links: open in a new tab with `rel="noopener noreferrer"`. Allow only `http:`, `https:`
  and `mailto:`.
- Images in Markdown: do not load remote images. The chat machine often has no internet
  access, and remote images can track the user. Show the image as a link.
- Citation markers `[1]` become source buttons (§2.11). Do not change markers in code.
- Typography: use `@tailwindcss/typography` (`prose` classes) with the Skeleton theme
  colors, so headings, lists and tables look correct in light and dark mode.

Streaming:

- An incomplete answer often has open code fences or half tables. Before each render, close
  an open code fence temporarily, so the rest of the text does not show as code.
- Render at most once for each animation frame (`requestAnimationFrame`). Long answers with
  many small deltas otherwise slow the page.

Where Markdown is used:

- Assistant messages: always.
- User messages: plain text with line breaks. Users do not expect their text to change.
- Tool results: plain text in a `<pre>` block. If the result is JSON, format it.

Math (LaTeX) is out of scope. Formulas show as the raw text that the model writes.

### 2.14 Access for Researchers

The Assistant is for Administrators and Researchers. The rest of tms-ui stays
Administrator-only. Guests cannot sign in to tms-ui.

| Area                | Administrator | Researcher |
| ------------------- | ------------- | ---------- |
| Assistant (`/chat`) | Yes           | Yes        |
| Users, Remote PCs   | Yes           | No         |

UI changes:

- `auth.svelte.ts`:
    - Replace `ADMIN_ROLE` with `UI_ROLES = ["Administrator", "Researcher"]`. Login fails when
      the token has none of these roles. The error message stays the same.
    - Expose `roles` and `hasRole(role)`, from the access token. Update them after each refresh,
      because a refresh can change the roles.
- Move `users` and `pcs` into a route group `src/routes/(app)/(admin)/`. Its
  `+layout.svelte` redirects users without the Administrator role to `/chat`. The URLs do
  not change.
- `(app)/+layout.svelte`: each nav item has a `roles` list. Show only the items that the user
  can open. The header title changes from "TMS Admin" to "TMS".
- `(app)/+page.ts`: redirect Administrators to `/users` and Researchers to `/chat`. A `load`
  function in SPA mode can read `auth`, because it runs in the browser.

The UI checks are for navigation only. The backend enforces access on each request.

Backend changes (for later):

- New policy `AppPolicies.ChatUser`: `RequireRole(Administrator, Researcher)`. Apply it to
  the `/api/chat` endpoint group.
- The other endpoint groups keep the `Administrator` policy.

### 2.15 More than one tab

The same conversation can be open in two tabs. Without coordination, both tabs follow the
same running turn and write the same events to IndexedDB.

- Follow a turn only while the tab holds the Web Lock `tms.chat.turn.<messageId>`. Each tab
  that knows about the turn waits for the lock (`navigator.locks.request` without
  `ifAvailable`). When the tab that holds the lock closes, the browser gives the lock to the
  next tab. That tab reads the message again and continues from its `lastEventSeq`.
- Tabs that wait show the progress from IndexedDB, at the write interval (500 ms).
- After each write, post `{ conversationId }` on a `BroadcastChannel("tms.chat")`. Other
  tabs read the changed conversation again from IndexedDB. This also updates the
  conversation list (new, renamed and deleted conversations).
- Send stays disabled in all tabs while a turn runs in that conversation (§2.12).

Estimate: approximately 50 lines in `session.ts` and `conversations.svelte.ts`. Both APIs
are built into all current browsers. No new dependency.

Web Locks exist only in secure contexts (HTTPS or `localhost`). The UI can be served over
plain HTTP on the local network. Thus:

- Make event writes idempotent: ignore an event with `seq <= lastEventSeq`.
- Without `navigator.locks`, each tab follows the turn. The result is the same; only the
  network use is higher.
- `BroadcastChannel` and IndexedDB work without a secure context.

## 3. UI

### 3.1 Routes and navigation

- Add an "Assistant" item (icon `bot` or `message-square`) to the sidebar in
  `src/routes/(app)/+layout.svelte`.
- One sidebar: `src/routes/(app)/+layout.svelte` shows the navigation, and under `/chat`
  also the conversation list below it. The chat pages use the full width and height of the
  viewport. There is no footer.
- `src/routes/(app)/chat/+page.svelte` — empty state with a "New conversation" button.
- `src/routes/(app)/chat/[id]/+page.svelte` — the conversation.
- The chat area fills the viewport height. The message list scrolls; the composer stays at
  the bottom.

### 3.2 Conversation list

- "New conversation" button at the top.
- Search by name.
- Groups: Today, Yesterday, Last 7 days, Older. Sort by last activity.
- Each row: name, time of last activity, a menu with Rename and Delete.
- Delete asks for confirmation. It removes the messages and the blobs. It also deletes the
  chat session on the server (errors are ignored).
- Mobile layout is out of scope for now.

### 3.3 New conversation dialog

Skeleton `Dialog` with three steps (same pattern as the import wizards):

1. Resources: search box, tree with checkboxes, selection panel. At least one resource is
   required.
2. Autonomy level: three option cards (Strict, Balanced, Open), see §2.10. Default:
   Balanced.
3. Name: required, max 100 characters. The field is prefilled from the selection: the label
   of the first selected Work (or item) and "+N more" if there are more, for example
   "Doom +2 more". The user can edit it. This step also shows a summary of steps 1 and 2.

The resource step comes first, so the prefill has data.

"Create" does these steps:

1. Write the conversation to IndexedDB.
2. Call `POST /api/chat/sessions` and save the session id.
3. Open `/chat/<id>`. Pre-processing continues in the background (§2.4).

### 3.4 Conversation view

Header:

- Name (click to rename).
- Resource chips with status. Show the first three and "+N more" with a popover. The
  popover has two groups: Base and Pinned.
- Autonomy level badge with a menu to change it (§2.10).
- Context meter (§2.6).

Messages:

- User message: text, image thumbnails, document chips and resource chips.
- Assistant message: Markdown (§2.13).
- Citation markers and a "Sources" list (§2.11).
- Tool steps: one collapsed row for each tool call ("Searched paratexts"). Expand to see
  the arguments and the result. A running step shows the elapsed time and progress (§2.12).
- Actions on the last assistant message: Copy, Regenerate.
- Status: "Waiting for the server", streaming cursor, "Stopped", "Lost", or an error with a
  Retry button.
- Automatic scroll to the bottom while streaming, unless the user scrolled up.

Composer:

- Text area that grows with the text. Enter sends; Shift+Enter adds a new line.
- Attach button (Skeleton `FileUpload`), drag and drop on the conversation, paste of images.
- "Add resource" button (§2.8).
- Chips for documents and resources: status (Processing, Ready, Failed with retry), pin
  toggle, remove.
- Send is disabled only while an upload is in progress or the context is full. Pre-processing
  does not block Send (§2.4).
- While a turn runs, Send changes to Stop. Stop calls the cancel endpoint (§2.12). The
  partial answer stays in the history with the status "stopped".

## 4. Backend contract (proposal, for later)

All endpoints need the Administrator or the Researcher role (`AppPolicies.ChatUser`,
§2.14).

```
GET    /api/chat/model
       → { model, contextWindow, supportsImages, acceptedDocumentTypes, maxDocumentBytes }

GET    /api/chat/resources?parentKind=&parentId=&search=
       → [{ kind: "work"|"workVersion"|"paratext", id, label, hasChildren, path? }]
       No parameters: the Works. With parentKind and parentId: the children of that node.
       With search: matches of any kind, each with `path` (the labels of its ancestors).

POST   /api/chat/sessions
       body: { resources: ResourceRef[] }
       → 201 { sessionId, items: ItemStatus[] }

GET    /api/chat/sessions/{sessionId}
       → { items: ItemStatus[] }            ItemStatus = { key, status, error? }

DELETE /api/chat/sessions/{sessionId}       → 204

POST   /api/chat/sessions/{sessionId}/resources
       body: { resources: ResourceRef[] }
       → 202 { items: ItemStatus[] }

POST   /api/chat/sessions/{sessionId}/documents      (multipart/form-data, one file)
       → 202 { documentId, status }

POST   /api/chat/sessions/{sessionId}/turns
       body: { autonomyLevel: "strict"|"balanced"|"open", resources: ResourceRef[],
               documentIds: string[], messages: ChatMessage[] }
       → 202 { turnId }

GET    /api/chat/sessions/{sessionId}/turns/{turnId}/events?after=<seq>
       (Accept: text/event-stream)
       → replay of the events after <seq>, then live events, see §2.2

POST   /api/chat/sessions/{sessionId}/turns/{turnId}/cancel   → 202
```

Each message in `messages` carries its own `resources` and `documentIds`. The top-level
lists are the conversation scope (base and pinned). `messages` contains user messages and
completed or stopped assistant messages (§5 data model). Failed turns are not sent.
Each image in a user message carries `dataUrl` (a `data:` URL of the downscaled image): the
server keeps no history, so each turn sends the images again. The stored copy has no
`dataUrl`.

SSE format of the events stream: `event:` is the event type, `id:` is the sequence number,
`data:` is the JSON payload without the `type` field. For a `source` event the payload is
the `Source` object.

Every `/sessions/{sessionId}` endpoint returns `404` with code `session_not_found` when the
session does not exist. The client then follows §2.5.

Notes for the backend:

- `scripts/chat-stub-server.mjs` implements this contract in about 350 lines of Node, with
  no dependencies. Use it as the reference for the wire format: paths, status codes,
  error bodies (`{ code, message }`) and the SSE format.
- Behind nginx, the events endpoint needs `proxy_buffering off` (or the response header
  `X-Accel-Buffering: no`, which the stub sends). Otherwise nginx holds the events back.
  Also set `proxy_read_timeout` above the keep-alive interval: the stub sends a `:` comment
  line every 15 s.
- Turns need temporary server state: a job runner and an event buffer for each turn
  (§2.12). An in-memory store is enough at first. A restart then loses running turns, and
  the client shows them as "lost".

- mas-asec `GET /api/v1/works` returns all works, with no search and no paging. The
  resources endpoint must filter on the tms-backend side, or mas-asec needs a search
  parameter.
- mas-asec has `GET /api/v1/works/{id}/versions`, `GET /api/v1/works/{id}/paratexts` and
  `GET /api/v1/versions/{id}/paratexts`. These are enough for lazy children.

## 5. Client code layout

```
src/lib/chat/
    types.ts                  Conversation, ChatMessage, Attachment, ResourceRef, ChatEvent
    db.ts                     IndexedDB access (stores: conversations, messages, blobs)
    conversations.svelte.ts   Reactive store: list, create, rename, delete, append
    api.ts                    ChatApi interface (§4) + HTTP implementation; PUBLIC_CHAT_MOCK
                              selects the mock
    sse.ts                    SSE parser for the turn events
    turns.svelte.ts           Turn service: send, regenerate, stop; live message; reconnect
    messages.ts               Message loading, event application, history for the model
    markdown.ts               marked + DOMPurify rendering, citations, safe links
    mock-turns.ts             Mock turn runner (scripts selected by words in the prompt)
    clipboard.ts              Copy with a fallback outside secure contexts
    session.ts                Chat session create, status polling, recovery (§2.5)
    selection.svelte.ts       Cascading selection model of the resource tree (§2.7)
    autonomy.ts               Autonomy level names, descriptions, confidence badges
    mock.ts                   Mock ChatApi, mock archive tree, mock pre-processing
    tokens.ts                 Token estimate and threshold helpers
    attachments.ts            Image downscale, document type check, upload
src/lib/components/chat/
    ConversationList.svelte
    NewConversationDialog.svelte
    ResourceTree.svelte
    ResourceChips.svelte
    MessageList.svelte
    MessageItem.svelte
    ToolStep.svelte
    SourceList.svelte
    Markdown.svelte
    Composer.svelte
    AttachmentChip.svelte
    ContextMeter.svelte
```

Data model (outline):

```ts
type ResourceKind = "work" | "workVersion" | "paratext";
type ProcessingStatus = "processing" | "ready" | "failed";
type AutonomyLevel = "strict" | "balanced" | "open";

interface ResourceRef {
    kind: ResourceKind;
    id: string; // Guid for works and versions, integer as text for paratexts
    label: string;
    path: string[]; // labels of the ancestors, for display
    includeDescendants: boolean;
}

interface Conversation {
    id: string;
    title: string;
    sessionId: string | null;
    autonomyLevel: AutonomyLevel;
    resources: ResourceRef[]; // base, fixed after creation
    pinnedResources: ResourceRef[];
    pinnedDocuments: DocumentAttachment[];
    createdAt: string;
    updatedAt: string;
    lastUsage: { promptTokens: number; completionTokens: number; contextWindow: number } | null;
}

interface ImageAttachment {
    id: string;
    kind: "image";
    name: string;
    mimeType: string;
    blobId: string;
}

interface DocumentAttachment {
    id: string;
    kind: "document";
    name: string;
    mimeType: string;
    size: number;
    blobId: string; // original file, used for re-upload (§2.5)
    documentId: string | null; // server id, null until uploaded
}

type ChatMessage =
    | {
          id: string;
          role: "user";
          text: string;
          images: ImageAttachment[];
          documents: DocumentAttachment[];
          resources: ResourceRef[];
          createdAt: string;
      }
    | {
          id: string;
          role: "assistant";
          steps: (TextStep | ToolStep)[]; // text and tool calls, in order
          sources: Source[];
          turnId: string | null;
          lastEventSeq: number;
          autonomyLevel: AutonomyLevel;
          status: "queued" | "running" | "done" | "stopped" | "lost" | "error";
          error?: string;
          createdAt: string;
      };

type TextStep = { type: "text"; text: string };
type ToolStep = {
    type: "tool";
    id: string;
    name: string;
    arguments: string;
    result?: string;
    isError?: boolean;
    progress?: { message: string; percent?: number };
    startedAt: string;
    endedAt?: string;
};
```

One assistant message holds the full turn. The steps keep the order of text and tool calls,
so the UI shows them as they happened. There is no separate tool message. The server
converts the steps to OpenAI messages (assistant with `tool_calls`, `tool`, assistant) when
it sends the history to the model.

Processing status is not stored. It comes from the chat session (§2.4) and lives in memory.

Other changes:

- `src/lib/api.ts`: add `apiStream()`. It uses the same bearer and 401-refresh logic as
  `api()`, and returns the `Response` body for the SSE parser. Do not use `EventSource`: it
  cannot send a POST body or an `Authorization` header.
- `doFetch()` sets `Content-Type: application/json` for every body. Skip this for `FormData`,
  so the browser sets the multipart boundary.
- `.env` / `.env.example`: `PUBLIC_CHAT_MOCK=false` uses the backend. Set it to `true`
  to select the in-browser mock for development.
- New dependencies: `marked`, `dompurify`, `@tailwindcss/typography`, `idb` (small typed
  IndexedDB wrapper).
- `auth.svelte.ts`: expose the `sub` claim for the per-user database name.

## 6. Implementation phases

All nine phases are implemented in `tms-ui`. The HTTP client uses `/api/chat` on
`tms-backend` by default. Development can also use the in-browser mock
(`PUBLIC_CHAT_MOCK=true`) or the HTTP stub server (phase 9).

1. **Base**: Researcher access (§2.14), types, IndexedDB, conversation store, tab sync
   (§2.15), routes, sidebar item, conversation list with rename and delete.
2. **New conversation**: dialog, resource tree with lazy loading, cascade and duplicate
   sync, autonomy level step, name prefill, mock archive data, mock chat session.
3. **Chat with the mock**: SSE parser, mock turn runner (text, sources, tool steps, slow
   tools with progress, usage, errors, "not ready" tool results), message list, Markdown
   with streaming, citations, retry, regenerate. The mock answers
   must contain all Markdown features of §2.13, so the renderer gets a full test.
4. **Long-running turns**: event persistence, reconnect with `after`, cancel, queued state,
   turn lock (§2.15), running indicator in the list, browser notification.
5. **Context meter**: usage events, draft estimate, thresholds, "context full" state.
6. **Attachments and pre-processing**: image downscale, paste and drop, document upload,
   status polling, chips.
7. **Resources after creation**: "Add resource" in the composer, pin toggle, pinned group in
   the header. Autonomy level change in the header.
8. **Session recovery** (§2.5) with a mock that "loses" sessions and turns.
9. **Real client**: HTTP implementation against §4, tested end to end with
   `scripts/chat-stub-server.mjs` (SSE through the Vite proxy, multipart upload, reconnect,
   cancel, session recovery). Test it again against tms-backend when the endpoints exist.

The mock turn runner runs in the browser with timers. It must support reconnect, so a
reload during a mock turn is a real test of phase 4.

Run `npm run check`, `npm run lint` and `npm run format` after each phase.

## 7. Risks

- **Storage quota**: IndexedDB can be evicted under storage pressure. Call
  `navigator.storage.persist()` and show the usage in the conversation list footer.
- **Large documents**: the client keeps all original files for recovery. Show the storage
  use, and let the user delete old conversations.
- **Model without vision**: images fail on a text-only model. `supportsImages` hides the
  option.
- **Small context windows**: llama.cpp setups often use 8k–32k tokens. Large tool results
  fill this fast. The meter and the "new conversation" action are the v1 answer.
- **XSS from model output**: always sanitize the Markdown HTML. Uploaded HTML documents go
  to the server only. The UI never renders them.
- **Lost history**: the history exists only in one browser. Export is a future improvement
  (§10).

## 8. Resolved decisions

1. **Hierarchy** — Work → Work version. A Paratext links to a Work or a Work version, and
   can link to many of them (§2.7).
2. **Selection** — cascade with tri-state parents. A fully checked node is stored as one
   reference with `includeDescendants` (§2.7).
3. **Resources after creation** — message scope by default, with an optional pin to the
   conversation. Base resources stay fixed (§2.8).
4. **Documents** — all text formats, including HTML. The server list is the authority
   (§2.9). Pre-processing is asynchronous and does not block the chat (§2.4).
5. **Logout** — keep the history in the per-user database (§2.3).
6. **Names** — required, prefilled from the selected resources, editable (§3.3).
7. **Document text in the context** — depends on the use case. The RAG does most of the work,
   so the context estimate does not include documents (§2.6).
8. **Chat session lifetime** — no fixed limit. The server deletes idle sessions only when it
   needs the resources (§2.12).
9. **Long tool calls** — turns run as server jobs with an event buffer and reconnect (§2.12).

10. **Autonomy levels** — Strict, Balanced and Open. Default: Balanced. The level selects
    only the system prompt and the tools (§2.10).
11. **Markdown** — full GitHub-flavored Markdown. No code highlighting in v1. No LaTeX
    (§2.13).
12. **Users** — Administrators and Researchers can use the Assistant. The rest of tms-ui
    stays Administrator-only (§2.14).
13. **Message editing and branches** — not in v1. Regenerate replaces the last answer only.
14. **Answer feedback** (ratings, comments) — out of scope.
15. **More than one tab** — Web Locks and a BroadcastChannel (§2.15).
16. **Mock data** — no real archive data yet. The mock uses invented data with the same
    shape as mas-asec (§2.7): Guid ids for Works and versions, integer ids for Paratexts,
    Paratexts linked to more than one item.

## 9. Open items

None at this time.

## 10. Future improvements

- **Resource links**: Works, Work versions and Paratexts have pages in the archive. These
  pages are often not accessible from the chat machine. If they are, the server can send
  them as the source `url`, and the UI can link resource sources and resource chips.
- **Code blocks**: syntax highlighting (for example `highlight.js`, loaded on first use), a
  language label and a Copy button (§2.13).
- **Export**: export of a conversation to JSON or Markdown.
