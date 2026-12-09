import type { LlmCallStatus } from '@opspilot/shared/contracts';
import { z } from 'zod';
import { LlmError } from './errors';
import type { LlmProvider, LlmRequest, LlmUsage } from './types';

/** One attempt against one provider. */
export interface LlmCallRecord {
    requestId: string;
    module: string;
    task: string;
    promptVersion: string;
    provider: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
    latencyMs: number;
    status: LlmCallStatus;
    attempt: number;
    isFallback: boolean;
}

export interface LlmCallLog {
    /** Resolves with the ID of the stored record. */
    record(call: LlmCallRecord): Promise<string>;
    countSince(since: Date): Promise<number>;
}

export interface JsonTask<T> {
    /** Selects the provider chain. */
    task: string;
    module: string;
    requestId: string;
    promptVersion: string;
    request: LlmRequest;
    /** The shape the provider is asked to produce. */
    jsonSchema: object;
    /** The answer is checked against this, whatever the provider promised. */
    schema: z.ZodType<T>;
}

export interface RoutedResult<T> {
    data: T;
    /** The call record of the successful attempt. */
    callId: string;
    provider: string;
    model: string;
}

export type UnavailableReason = 'not_configured' | 'daily_cap' | 'all_failed';

export class LlmUnavailableError extends Error {
    constructor(
        readonly reason: UnavailableReason,
        message: string,
    ) {
        super(message);
        this.name = 'LlmUnavailableError';
    }
}

export interface RouterOptions {
    /** Attempts allowed per UTC day, counted from the call log. */
    dailyCallCap: number;
    sleep?: (ms: number) => Promise<void>;
    random?: () => number;
    now?: () => Date;
    onFailure?: (message: string) => void;
}

/** Longer rate-limit waits are not worth it while a fallback is available. */
const MAX_RATE_LIMIT_WAIT_MS = 5000;
const BACKOFF_MS = 500;

/**
 * Sends a task to its providers in order. It owns retry, fallback, validation and
 * logging, so adapters stay a single request each. A provider gets at most one retry.
 */
export class LlmRouter {
    constructor(
        private readonly routes: Readonly<Record<string, readonly LlmProvider[]>>,
        private readonly log: LlmCallLog,
        private readonly options: RouterOptions,
    ) {}

    async generateJson<T>(task: JsonTask<T>): Promise<RoutedResult<T>> {
        const chain = this.routes[task.task] ?? [];
        if (!chain.length) {
            throw new LlmUnavailableError(
                'not_configured',
                `No LLM provider is configured for "${task.task}"`,
            );
        }

        let attempt = 0;
        for (const [position, provider] of chain.entries()) {
            let request = task.request;
            for (let retried = false; ; retried = true) {
                await this.checkCap();
                attempt++;
                const started = Date.now();
                const record = (status: LlmCallStatus, usage?: LlmUsage) =>
                    this.log.record({
                        requestId: task.requestId,
                        module: task.module,
                        task: task.task,
                        promptVersion: task.promptVersion,
                        provider: provider.id,
                        model: provider.model,
                        inputTokens: usage?.inputTokens ?? 0,
                        outputTokens: usage?.outputTokens ?? 0,
                        latencyMs: Date.now() - started,
                        status,
                        attempt,
                        isFallback: position > 0,
                    });

                let failure: LlmError;
                let usage: LlmUsage | undefined;
                try {
                    const result = await provider.generateJson(request, task.jsonSchema);
                    usage = result.usage;
                    const parsed = task.schema.safeParse(result.data);
                    if (parsed.success) {
                        return {
                            data: parsed.data,
                            callId: await record('ok', usage),
                            provider: provider.id,
                            model: provider.model,
                        };
                    }
                    failure = new LlmError('invalid', z.prettifyError(parsed.error));
                } catch (error) {
                    if (!(error instanceof LlmError)) throw error;
                    failure = error;
                }

                await record(failure.kind, usage);
                this.options.onFailure?.(
                    `${provider.id}:${provider.model} attempt ${attempt} ${failure.kind}: ${failure.message}`,
                );
                const wait = retried ? null : this.retryDelay(failure);
                if (wait === null) break;
                if (wait > 0) await this.sleep(wait);
                if (failure.kind === 'invalid') request = repair(task.request, failure);
            }
        }
        throw new LlmUnavailableError(
            'all_failed',
            `Every LLM provider for "${task.task}" failed`,
        );
    }

    /** Milliseconds to wait before retrying the same provider, or null to move on. */
    private retryDelay({ kind, details }: LlmError): number | null {
        if (kind === 'timeout' || kind === 'invalid') return 0;
        if (kind === 'rate_limited') {
            const wait = details.retryAfterMs;
            return wait !== undefined && wait <= MAX_RATE_LIMIT_WAIT_MS ? wait : null;
        }
        // Network failures and server errors may pass; a bad key or model will not.
        const status = details.httpStatus;
        if (status !== undefined && status < 500) return null;
        const random = this.options.random ?? Math.random;
        return BACKOFF_MS + Math.floor(random() * BACKOFF_MS);
    }

    private async checkCap(): Promise<void> {
        const now = this.options.now?.() ?? new Date();
        const midnight = new Date(now);
        midnight.setUTCHours(0, 0, 0, 0);
        if ((await this.log.countSince(midnight)) >= this.options.dailyCallCap) {
            throw new LlmUnavailableError(
                'daily_cap',
                'The daily limit of LLM calls is used up',
            );
        }
    }

    private sleep(ms: number): Promise<void> {
        return (
            this.options.sleep?.(ms) ?? new Promise((resolve) => setTimeout(resolve, ms))
        );
    }
}

function repair(request: LlmRequest, failure: LlmError): LlmRequest {
    return {
        ...request,
        user:
            `${request.user}\n\nYour previous answer was rejected:\n` +
            `${failure.message.slice(0, 500)}\nReturn only corrected JSON.`,
    };
}
