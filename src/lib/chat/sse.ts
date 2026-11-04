export interface SseMessage {
    id: string | null;
    event: string;
    data: string;
}

/**
 * Parses a Server-Sent Events stream (WHATWG format). Yields one message for each blank
 * line that ends a block with data. Comment lines (`:`) are keep-alives and are ignored.
 */
export async function* parseSse(stream: ReadableStream<Uint8Array>): AsyncGenerator<SseMessage> {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let id: string | null = null;
    let event = "";
    let data: string[] = [];

    try {
        while (true) {
            const { value, done } = await reader.read();
            if (done) return;
            buffer += decoder.decode(value, { stream: true });

            let newline: number;
            while ((newline = buffer.search(/\r\n|\r|\n/)) >= 0) {
                // A "\r" at the end can be the first half of "\r\n"; wait for the next chunk.
                if (newline === buffer.length - 1 && buffer.endsWith("\r")) break;
                const line = buffer.slice(0, newline);
                buffer = buffer.slice(newline + (buffer.startsWith("\r\n", newline) ? 2 : 1));

                if (line === "") {
                    if (data.length > 0) {
                        yield { id, event: event || "message", data: data.join("\n") };
                    }
                    event = "";
                    data = [];
                    continue;
                }
                if (line.startsWith(":")) continue;

                const colon = line.indexOf(":");
                const field = colon < 0 ? line : line.slice(0, colon);
                let fieldValue = colon < 0 ? "" : line.slice(colon + 1);
                if (fieldValue.startsWith(" ")) fieldValue = fieldValue.slice(1);

                if (field === "data") data.push(fieldValue);
                else if (field === "event") event = fieldValue;
                else if (field === "id") id = fieldValue;
            }
        }
    } finally {
        reader.releaseLock();
    }
}
