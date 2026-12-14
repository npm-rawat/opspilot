import { IpRateLimiter } from './ip-rate-limiter';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

describe('IpRateLimiter', () => {
    let time: number;
    const limiter = (perMinute: number, perDay: number, maxKeys?: number) =>
        new IpRateLimiter({ perMinute, perDay }, () => time, maxKeys);

    beforeEach(() => (time = 1_000_000));

    it('refuses past the minute limit until the window slides', () => {
        const limit = limiter(2, 100);
        expect(limit.take('a')).toBe(0);
        time += 10_000;
        expect(limit.take('a')).toBe(0);
        expect(limit.take('a')).toBe(50_000);
        time += 50_000;
        expect(limit.take('a')).toBe(0);
        expect(limit.take('a')).toBe(10_000);
    });

    it('refuses past the day limit and reports the longer wait', () => {
        const limit = limiter(5, 2);
        limit.take('a');
        time += HOUR;
        limit.take('a');
        expect(limit.take('a')).toBe(23 * HOUR);
        time += 23 * HOUR;
        expect(limit.take('a')).toBe(0);
    });

    it('does not count refused calls', () => {
        const limit = limiter(1, 100);
        limit.take('a');
        time += MINUTE - 1;
        expect(limit.take('a')).toBe(1);
        time += 1;
        expect(limit.take('a')).toBe(0);
    });

    it('tells what is left without counting', () => {
        const limit = limiter(3, 4);
        expect(limit.allowance('a')).toEqual({ limit: 3, remaining: 3, wait: 0 });
        limit.take('a');
        limit.take('a');
        limit.take('a');
        expect(limit.allowance('a')).toEqual({ limit: 3, remaining: 0, wait: MINUTE });
        time += MINUTE;
        expect(limit.allowance('a').remaining).toBe(1);
        expect(limit.allowance('a').remaining).toBe(1);
    });

    it('counts each address on its own', () => {
        const limit = limiter(1, 1);
        expect(limit.take('a')).toBe(0);
        expect(limit.take('b')).toBe(0);
        expect(limit.take('a')).toBeGreaterThan(0);
    });

    it('refuses everything at a limit of 0', () => {
        expect(limiter(0, 5).take('a')).toBeGreaterThan(0);
        expect(limiter(5, 0).take('a')).toBeGreaterThan(0);
    });

    it('forgets the address used longest ago past its bound', () => {
        const limit = limiter(1, 1, 2);
        limit.take('a');
        limit.take('b');
        limit.take('c');
        expect(limit.take('b')).toBeGreaterThan(0);
        expect(limit.take('a')).toBe(0);
    });
});
