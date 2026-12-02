/** Checks on generated text: length, no contact details or placeholders, no near copies. */
import { z } from 'zod';

export const TicketText = z.object({
    subject: z.string().trim().min(3).max(150),
    body: z.string().trim().min(15).max(2000),
    summary: z.string().trim().min(10).max(300),
});
export type TicketText = z.infer<typeof TicketText>;

const FORBIDDEN: readonly [RegExp, string][] = [
    [/[\w.+-]+@[\w-]+\.\w+/, 'email address'],
    [/https?:\/\/|www\./i, 'link'],
    [/\[(your|name|company|customer|email|date)[^\]]*\]/i, 'placeholder'],
    [/\+?\d[\d ()-]{8,}\d/, 'phone-like number'],
    [
        /\b(slack|jira|github|gitlab|google|gmail|microsoft|outlook|zoom|dropbox|trello|asana|salesforce)\b/i,
        'real company name',
    ],
];

/** Normalises the typographic characters models like, so the data stays plain. */
export function normalise(text: string): string {
    return text
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/[\u201c\u201d]/g, '"')
        .replace(/[\u2010-\u2012\u2212]/g, '-')
        .replace(/[\u00a0\u2009\u202f]/g, ' ')
        .trim();
}

function shingles(text: string): Set<string> {
    const words = text.toLowerCase().match(/[a-z0-9']+/g) ?? [];
    if (words.length < 3) return new Set([words.join(' ')]);
    return new Set(words.slice(2).map((_, i) => words.slice(i, i + 3).join(' ')));
}

function jaccard(a: Set<string>, b: Set<string>): number {
    let shared = 0;
    for (const item of a) if (b.has(item)) shared++;
    return shared / (a.size + b.size - shared || 1);
}

/**
 * Remembers accepted tickets. One index covers all sets, so dev and eval tickets
 * cannot be near copies of demo tickets.
 */
export class DuplicateIndex {
    private readonly seen: { subject: string; shingles: Set<string> }[] = [];

    isDuplicate(ticket: TicketText): boolean {
        const subject = ticket.subject.toLowerCase();
        const mine = shingles(ticket.body);
        return this.seen.some((other) => {
            const similarity = jaccard(mine, other.shingles);
            return similarity > 0.5 || (other.subject === subject && similarity > 0.25);
        });
    }

    add(ticket: TicketText): void {
        this.seen.push({
            subject: ticket.subject.toLowerCase(),
            shingles: shingles(ticket.body),
        });
    }
}

export type Checked = { ok: true; text: TicketText } | { ok: false; reason: string };

export function checkTicket(raw: TicketText, index: DuplicateIndex): Checked {
    const parsed = TicketText.safeParse({
        subject: normalise(raw.subject),
        body: normalise(raw.body),
        summary: normalise(raw.summary),
    });
    if (!parsed.success) {
        return { ok: false, reason: `length: ${parsed.error.issues[0].path.join('.')}` };
    }
    const text = parsed.data;
    const all = `${text.subject}\n${text.body}\n${text.summary}`;
    const hit = FORBIDDEN.find(([pattern]) => pattern.test(all));
    if (hit) return { ok: false, reason: hit[1] };
    if (index.isDuplicate(text)) return { ok: false, reason: 'near duplicate' };
    return { ok: true, text };
}
