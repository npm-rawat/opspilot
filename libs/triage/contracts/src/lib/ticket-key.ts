/** The short ID people use for a ticket, such as `OPS-12`. */
export const TICKET_PREFIX = 'OPS';

export const ticketKey = (number: number) => `${TICKET_PREFIX}-${number}`;

const KEY = new RegExp(`^(?:${TICKET_PREFIX}[- ]?)?([1-9][0-9]{0,8})$`, 'i');

/** The number in `OPS-12`, `ops12` or `12`; null for anything else. */
export function ticketNumber(text: string): number | null {
    const found = KEY.exec(text.trim());
    return found ? Number(found[1]) : null;
}
