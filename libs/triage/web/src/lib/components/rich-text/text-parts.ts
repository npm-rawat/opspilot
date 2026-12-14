import type { RichNode } from '@opspilot/triage/contracts';

/** Words to proofread: not code, and not bare spacing. */
const prose = (node: RichNode) =>
    !!node.text?.trim() && !node.marks?.some((mark) => mark.type === 'code');

function walk(node: RichNode, visit: (text: RichNode) => void): void {
    if (node.type === 'codeBlock') return;
    if (prose(node)) visit(node);
    node.content?.forEach((child) => walk(child, visit));
}

/**
 * The pieces of text of a document, and a way to put corrected ones back without
 * touching its formatting, images or tables.
 */
export function textParts(doc: RichNode) {
    const texts: string[] = [];
    walk(doc, (node) => texts.push(node.text ?? ''));

    const apply = (fixed: readonly string[]): RichNode => {
        const copy = structuredClone(doc);
        let next = 0;
        walk(copy, (node) => {
            const before = node.text ?? '';
            const after = fixed[next++]?.trim();
            // The spacing around a piece joins it to its neighbours.
            if (after) {
                node.text =
                    before.slice(0, before.length - before.trimStart().length) +
                    after +
                    before.slice(before.trimEnd().length);
            }
        });
        return copy;
    };

    return { texts, apply };
}
