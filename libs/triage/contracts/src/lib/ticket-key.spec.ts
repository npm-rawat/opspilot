import { ticketKey, ticketNumber } from './ticket-key';

describe('ticket keys', () => {
    it('reads a key back, with or without the prefix', () => {
        expect(ticketNumber(ticketKey(12))).toBe(12);
        expect(ticketNumber(' ops 7 ')).toBe(7);
        expect(ticketNumber('42')).toBe(42);
    });

    it('leaves other words alone', () => {
        for (const text of ['OPS-', 'OPS-0', 'login 2', '12 users', '1234567890']) {
            expect(ticketNumber(text)).toBeNull();
        }
    });
});
