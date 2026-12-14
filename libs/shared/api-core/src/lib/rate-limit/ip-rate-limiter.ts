const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** Bounds memory when very many addresses call. */
const MAX_KEYS = 10_000;

export interface RateLimits {
    perMinute: number;
    perDay: number;
}

export interface Allowance {
    /** The most that can ever be made in one burst. */
    limit: number;
    remaining: number;
    /** Milliseconds until a call is allowed. */
    wait: number;
}

/**
 * Sliding-window counts in memory: they reset when the process restarts and are
 * not shared between instances, which is enough for one free web service.
 */
export class IpRateLimiter {
    /** Times of the allowed calls, oldest first. Keys are in order of last use. */
    private readonly calls = new Map<string, number[]>();

    constructor(
        private readonly limits: RateLimits,
        private readonly now: () => number = Date.now,
        private readonly maxKeys = MAX_KEYS,
    ) {}

    /**
     * Counts a call and returns 0, or returns how long to wait in milliseconds.
     * A refused call is not counted.
     */
    take(key: string): number {
        const now = this.now();
        const recent = this.recent(key, now);
        const wait = this.wait(recent, now);
        if (wait > 0) return wait;
        recent.push(now);
        this.calls.delete(key);
        this.calls.set(key, recent);
        this.forget(now);
        return 0;
    }

    /** What `key` may still do, without counting anything. */
    allowance(key: string): Allowance {
        const now = this.now();
        const recent = this.recent(key, now);
        const { perMinute, perDay } = this.limits;
        const inMinute = recent.filter((at) => now - at < MINUTE_MS).length;
        return {
            limit: Math.min(perMinute, perDay),
            remaining: Math.max(
                0,
                Math.min(perMinute - inMinute, perDay - recent.length),
            ),
            wait: this.wait(recent, now),
        };
    }

    private recent(key: string, now: number): number[] {
        return (this.calls.get(key) ?? []).filter((at) => now - at < DAY_MS);
    }

    private wait(recent: number[], now: number): number {
        return Math.max(
            waitFor(recent, this.limits.perMinute, MINUTE_MS, now),
            waitFor(recent, this.limits.perDay, DAY_MS, now),
        );
    }

    /** Drops addresses with nothing left to count, and the oldest past the bound. */
    private forget(now: number): void {
        for (const [key, times] of this.calls) {
            const last = times[times.length - 1];
            if (now - last < DAY_MS && this.calls.size <= this.maxKeys) return;
            this.calls.delete(key);
        }
    }
}

/** How long until fewer than `limit` calls fall inside the window. */
function waitFor(times: number[], limit: number, window: number, now: number): number {
    if (limit <= 0) return window;
    const blocking = times[times.length - limit];
    return blocking === undefined ? 0 : Math.max(0, blocking + window - now);
}
