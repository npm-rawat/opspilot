import { duration, firstDay, percent } from './dashboard';

describe('dashboard numbers', () => {
    it('takes no share of nothing', () => {
        expect(percent(0, 0)).toBeNull();
        expect(percent(1, 3)).toBe(33);
    });

    it('writes times in the unit that reads best', () => {
        expect(duration(null)).toBe('—');
        expect(duration(850)).toBe('850 ms');
        expect(duration(2400)).toBe('2.4 s');
    });

    it('counts today as one of the days', () => {
        const now = new Date('2026-12-15T23:30:00Z');
        expect(firstDay(1, now)).toBe('2026-12-15');
        expect(firstDay(30, now)).toBe('2026-11-16');
    });
});
