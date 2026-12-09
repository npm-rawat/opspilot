export interface ThrottleLimits {
    requestsPerMinute: number;
    tokensPerMinute: number;
}

/** Sliding one-minute window over requests and tokens. */
export class Throttle {
    private readonly calls: { at: number; tokens: number }[] = [];

    constructor(
        private readonly limits: ThrottleLimits,
        private readonly sleep: (ms: number) => Promise<void>,
        private readonly now: () => number = Date.now,
    ) {}

    async waitFor(estimatedTokens: number): Promise<void> {
        for (;;) {
            const cutoff = this.now() - 60_000;
            while (this.calls.length && this.calls[0].at <= cutoff) this.calls.shift();
            const used = this.calls.reduce((sum, call) => sum + call.tokens, 0);
            const fits =
                this.calls.length < this.limits.requestsPerMinute &&
                used + estimatedTokens <= this.limits.tokensPerMinute;
            if (fits || !this.calls.length) return;
            await this.sleep(this.calls[0].at + 60_000 - this.now() + 50);
        }
    }

    record(tokens: number): void {
        this.calls.push({ at: this.now(), tokens });
    }
}
