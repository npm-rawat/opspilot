/**
 * A formatted reply, as the editor's JSON. It is never HTML: only the node and mark
 * types below are accepted, and links and media may only point where they are
 * allowed to.
 */
import { z } from 'zod';

export interface RichNode {
    type: string;
    attrs?: Record<string, unknown>;
    text?: string;
    marks?: { type: string; attrs?: Record<string, unknown> }[];
    content?: RichNode[];
}

/** How a doc refers to an uploaded file. */
export const ATTACHMENT_PREFIX = 'attachment:';
export const PANEL_KINDS = ['info', 'note', 'success', 'warning', 'error'] as const;
export const MAX_DOC_CHARS = 60_000;
const MAX_DEPTH = 12;

const NODES = new Set(
    (
        'doc paragraph text heading bulletList orderedList listItem taskList taskItem ' +
        'blockquote codeBlock horizontalRule hardBreak image video panel table ' +
        'tableRow tableCell tableHeader'
    ).split(' '),
);
const MARKS = new Set('bold italic underline strike code link textStyle'.split(' '));

const MEDIA_SRC = /^attachment:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const LINK = /^(https?:\/\/|mailto:)/i;
const COLOUR = /^(#[0-9a-f]{3,8}|(rgb|hsl)a?\([\d.,% ]+\)|[a-z]+)$/i;

const matches = (value: unknown, pattern: RegExp) =>
    typeof value === 'string' && pattern.test(value);

function markOk(mark: NonNullable<RichNode['marks']>[number]): boolean {
    if (!MARKS.has(mark?.type)) return false;
    if (mark.type === 'link') return matches(mark.attrs?.['href'], LINK);
    const colour = mark.attrs?.['color'];
    return !colour || matches(colour, COLOUR);
}

function nodeOk(node: RichNode, depth: number): boolean {
    if (depth > MAX_DEPTH || typeof node !== 'object' || !node) return false;
    if (!NODES.has(node.type)) return false;
    if (node.type === 'text' && typeof node.text !== 'string') return false;
    if (node.type === 'image' || node.type === 'video') {
        if (!matches(node.attrs?.['src'], MEDIA_SRC)) return false;
    }
    if (node.marks && !(Array.isArray(node.marks) && node.marks.every(markOk))) {
        return false;
    }
    if (node.content === undefined) return true;
    return (
        Array.isArray(node.content) &&
        node.content.every((child) => nodeOk(child, depth + 1))
    );
}

export function isRichDoc(value: unknown): value is RichNode {
    const doc = value as RichNode;
    return (
        doc?.type === 'doc' &&
        JSON.stringify(doc).length <= MAX_DOC_CHARS &&
        nodeOk(doc, 0)
    );
}

export const RichDoc = z.custom<RichNode>(isRichDoc, 'is not a supported document');

const BLOCKS = new Set(['paragraph', 'heading', 'codeBlock']);

/** The words of a doc, for the model, the edit ratio and search. */
export function docText(doc: RichNode): string {
    const walk = (node: RichNode): string => {
        if (node.type === 'text') return node.text ?? '';
        if (node.type === 'hardBreak') return '\n';
        if (node.type === 'image') return `[image: ${node.attrs?.['alt'] ?? ''}]\n`;
        if (node.type === 'video') return `[video: ${node.attrs?.['title'] ?? ''}]\n`;
        const inner = (node.content ?? []).map(walk).join('');
        if (node.type === 'listItem' || node.type === 'taskItem') {
            return `- ${inner.trim()}\n`;
        }
        if (node.type === 'tableCell' || node.type === 'tableHeader') {
            return `${inner.trim()} | `;
        }
        if (node.type === 'tableRow') return `${inner}\n`;
        return BLOCKS.has(node.type) ? `${inner}\n` : inner;
    };
    return (doc.content ?? [])
        .map((block) => walk(block).trimEnd())
        .join('\n\n')
        .trim();
}

/** Every file a doc shows. */
export function attachmentIds(doc: RichNode): string[] {
    const src = doc.attrs?.['src'];
    const own =
        typeof src === 'string' && src.startsWith(ATTACHMENT_PREFIX)
            ? [src.slice(ATTACHMENT_PREFIX.length)]
            : [];
    return own.concat(...(doc.content ?? []).map(attachmentIds));
}

/** Plain text as a doc: a blank line starts a paragraph, a single one breaks it. */
export function textDoc(text: string): RichNode {
    return {
        type: 'doc',
        content: text
            .trim()
            .split(/\n\s*\n/)
            .map((paragraph) => ({
                type: 'paragraph',
                content: paragraph
                    .split('\n')
                    .flatMap((line, i): RichNode[] => [
                        ...(i ? [{ type: 'hardBreak' }] : []),
                        ...(line ? [{ type: 'text', text: line }] : []),
                    ]),
            })),
    };
}
