/** Small seeded generator (mulberry32), so every run plans the same dataset. */
export class Rng {
    constructor(private state: number) {}

    /** In [0, 1). */
    next(): number {
        this.state = (this.state + 0x6d2b79f5) | 0;
        let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    /** Integer in [min, max]. */
    int(min: number, max: number): number {
        return min + Math.floor(this.next() * (max - min + 1));
    }

    pick<T>(items: readonly T[]): T {
        return items[this.int(0, items.length - 1)];
    }

    shuffle<T>(items: readonly T[]): T[] {
        const copy = [...items];
        for (let i = copy.length - 1; i > 0; i--) {
            const j = this.int(0, i);
            [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return copy;
    }

    uuid(): string {
        const hex = Array.from({ length: 32 }, () => this.int(0, 15).toString(16));
        hex[12] = '4';
        hex[16] = this.pick(['8', '9', 'a', 'b']);
        const s = hex.join('');
        return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
    }
}

/** Splits `total` into whole counts proportional to the weights (largest remainder). */
export function allocate<K extends string>(
    total: number,
    weights: Readonly<Partial<Record<K, number>>>,
): Record<K, number> {
    const entries = Object.entries(weights) as [K, number][];
    const sum = entries.reduce((acc, [, weight]) => acc + weight, 0);
    const shares = entries.map(([key, weight]) => {
        const exact = (total * weight) / sum;
        return { key, count: Math.floor(exact), rest: exact - Math.floor(exact) };
    });
    let left = total - shares.reduce((acc, share) => acc + share.count, 0);
    for (const share of [...shares].sort((a, b) => b.rest - a.rest)) {
        if (left-- <= 0) break;
        share.count++;
    }
    return Object.fromEntries(shares.map((s) => [s.key, s.count])) as Record<K, number>;
}
