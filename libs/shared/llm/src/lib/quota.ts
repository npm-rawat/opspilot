import type { LlmQuota } from '@opspilot/shared/contracts';

export interface Limit {
    requests: number | null;
    tokens: number | null;
}

/** Reads `provider:model=requests/tokens` pairs; either number may be left out. */
export function parseLimits(spec: string): Map<string, Limit> {
    return new Map(
        spec
            .split(',')
            .filter((entry) => entry.includes('='))
            .map((entry) => {
                const [name, value] = entry.split('=');
                const [requests, tokens] = value.split('/').map((n) => Number(n) || null);
                return [name.trim(), { requests, tokens: tokens ?? null }];
            }),
    );
}

export interface Routed {
    task: string;
    provider: string;
    model: string;
    fallback: boolean;
}

export interface Spent {
    provider: string;
    model: string;
    requests: number;
    tokens: number;
}

export function quota(
    since: Date,
    routes: readonly Routed[],
    spent: readonly Spent[],
    limits: ReadonlyMap<string, Limit>,
    cap: number,
): LlmQuota {
    const total = spent.reduce((sum, row) => sum + row.requests, 0);
    const models = new Map<string, LlmQuota['models'][number]>();
    for (const { task, provider, model, fallback } of routes) {
        const key = `${provider}:${model}`;
        const known = models.get(key);
        if (known) {
            known.tasks.push({ task, fallback });
            continue;
        }
        const used = spent.find((r) => r.provider === provider && r.model === model);
        const requests = used?.requests ?? 0;
        const tokens = used?.tokens ?? 0;
        const limit = limits.get(key);
        const outOfTokens = !!limit?.tokens && tokens >= limit.tokens;
        const own = limit?.requests ? limit.requests - requests : Infinity;
        models.set(key, {
            provider,
            model,
            tasks: [{ task, fallback }],
            requests: { used: requests, limit: limit?.requests ?? null },
            tokens: { used: tokens, limit: limit?.tokens ?? null },
            remaining: outOfTokens ? 0 : Math.max(0, Math.min(own, cap - total)),
        });
    }
    return {
        since: since.toISOString(),
        app: { used: total, limit: cap },
        models: [...models.values()],
    };
}
