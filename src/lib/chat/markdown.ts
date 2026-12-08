import { getClientI18n } from "$lib/i18n";
import DOMPurify from "dompurify";
import { Marked, Renderer, type Tokens } from "marked";

// Markdown rendering of model output (CHAT_PLAN.md §2.13). Model output and tool results can
// contain any text, also text from web pages, so the HTML always goes through DOMPurify.

const SAFE_PROTOCOLS = ["http:", "https:", "mailto:"];

/** Returns the URL when its protocol is safe to open, otherwise null. */
export function safeUrl(href: string | null | undefined): string | null {
    if (!href) return null;
    try {
        const url = new URL(href, window.location.href);
        return SAFE_PROTOCOLS.includes(url.protocol) ? url.href : null;
    } catch {
        return null;
    }
}

function escapeHtml(text: string): string {
    return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

const marked = new Marked({
    gfm: true,
    breaks: false,
    extensions: [
        {
            // Citation markers "[1]" (not "[1](url)", which is a link).
            name: "citation",
            level: "inline",
            start: (source) => source.match(/\[\d{1,3}\](?!\()/)?.index,
            tokenizer(source) {
                const match = /^\[(\d{1,3})\](?!\()/.exec(source);
                return match ? { type: "citation", raw: match[0], id: match[1] } : undefined;
            },
            renderer: (token) =>
                `<button type="button" class="citation" data-source="${escapeHtml(token.id)}">${escapeHtml(token.id)}</button>`
        }
    ],
    renderer: {
        // Remote images can track the user, and the chat machine is often offline.
        image({ href, text }: Tokens.Image) {
            const url = safeUrl(href);
            const label = getClientI18n().t("chat.markdownImage", { name: text || href });
            return url
                ? `<a href="${escapeHtml(url)}">${escapeHtml(label)}</a>`
                : escapeHtml(label);
        },
        table(token: Tokens.Table) {
            return `<div class="table-scroll">${Renderer.prototype.table.call(this, token)}</div>`;
        }
    }
});

DOMPurify.addHook("afterSanitizeAttributes", (node) => {
    if (node.tagName !== "A") return;
    const url = safeUrl(node.getAttribute("href"));
    if (url) {
        node.setAttribute("href", url);
        node.setAttribute("target", "_blank");
        node.setAttribute("rel", "noopener noreferrer");
    } else {
        node.removeAttribute("href");
    }
});

/**
 * Closes an open code fence, so the rest of a streaming answer does not show as code.
 * Only the rendered copy changes; the stored text stays as the model wrote it.
 */
function closeOpenFence(text: string): string {
    const fences = text.match(/^ {0,3}(```|~~~)/gm)?.length ?? 0;
    return fences % 2 === 1 ? `${text}\n\`\`\`` : text;
}

export function renderMarkdown(text: string, streaming: boolean): string {
    const html = marked.parse(streaming ? closeOpenFence(text) : text, { async: false });
    return DOMPurify.sanitize(html, { ADD_ATTR: ["target"] });
}
