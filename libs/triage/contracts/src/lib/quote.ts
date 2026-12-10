import { z } from 'zod';

/** One sentence of a ticket, split around the part that says how bad it is. */
export const KeyQuote = z.object({
    before: z.string(),
    mark: z.string(),
    after: z.string(),
});
export type KeyQuote = z.infer<typeof KeyQuote>;

/** Words that usually carry the weight of a support message. */
const SIGNALS =
    /\b(urgent(ly)?|asap|immediately|blocked|stuck|cannot|can[’']t|unable|locked out|crash\w*|freez\w*|fail\w*|broken|not working|does nothing|error\w*|lost|missing|deleted|security|charged|refund\w*|twice|slow\w*|tim(es|ing) out|how (do|can|to)|is there|would love|please add|wish|could you|can you|best way|wondering|disappear\w*|snaps? back|stopped|never)\b/gi;

/**
 * Picks the sentence with the most signal words and marks the clause holding the
 * first one. A plain rule, used when the model has not picked the words itself.
 */
export function keyQuote(body: string): KeyQuote | null {
    const sentences = body.match(/[^.!?\n]+[.!?]*/g)?.map((s) => s.trim()) ?? [];
    let best = '';
    let most = -1;
    for (const sentence of sentences.filter(Boolean)) {
        const hits = sentence.match(SIGNALS)?.length ?? 0;
        if (hits > most) {
            best = sentence;
            most = hits;
        }
    }
    if (!best) return null;
    const at = best.search(SIGNALS);
    if (at < 0) return { before: best, mark: '', after: '' };
    const breaks = [...best.matchAll(/[,;:—]|\s(?=(and|but|because|so)\s)/g)].map(
        (m) => m.index,
    );
    const start = Math.max(-1, ...breaks.filter((i) => i < at)) + 1;
    const end = Math.min(best.length, ...breaks.filter((i) => i > at));
    const clause = best.slice(start, end).trim();
    const from = best.indexOf(clause, start);
    return {
        before: best.slice(0, from),
        mark: clause,
        after: best.slice(from + clause.length),
    };
}

const MAX_HIGHLIGHT = 200;

/** Same length as the input, so positions found in it hold for the original. */
const plain = (text: string) =>
    text.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s/g, ' ');

/**
 * The model's highlight with the rest of its sentence. A model can misquote, so
 * words that are not really in the message fall back to the keyword rule.
 */
export function quoteFor(body: string, highlight?: string | null): KeyQuote | null {
    const wanted = highlight?.trim().replace(/^["'“‘…]+|["'”’…]+$/g, '') ?? '';
    const at =
        wanted && wanted.length <= MAX_HIGHLIGHT
            ? plain(body).indexOf(plain(wanted))
            : -1;
    if (at < 0) return keyQuote(body);
    const mark = body.slice(at, at + wanted.length);
    const start = /[^.!?\n]*$/.exec(body.slice(0, at))?.[0] ?? '';
    const rest = body.slice(at + mark.length);
    return {
        before: start.trimStart(),
        mark,
        after: /[.!?]$/.test(mark) ? '' : (/^[^.!?\n]*[.!?]*/.exec(rest)?.[0] ?? ''),
    };
}
