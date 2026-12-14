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
    /** Streams only. */
    firstTokenMs?: number;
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

export interface TextTask {
    task: string;
    module: string;
    requestId: string;
    promptVersion: string;
    request: LlmRequest;
    /** How long a provider may take to start writing, and to finish. */
    firstTokenTimeoutMs: number;
    timeoutMs: number;
}

export type TextEvent =
    | { type: 'start'; provider: string; model: string }
    | { type: 'token'; text: string }
    | { type: 'done'; callId: string; usage: LlmUsage; latencyMs: number };

/** A stream that was cancelled, or that broke after text had been sent. */
export class LlmStreamError extends Error {
    constructor(
        readonly reason: 'cancelled' | 'interrupted',
        /** The call record of the broken attempt. */
        readonly callId: string,
    ) {
        super(`The stream was ${reason}`);
        this.name = 'LlmStreamError';
    }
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
        const chain = this.chain(task.task);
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

    /**
     * Streams plain text. Until the first piece arrives this retries and falls back
     * like `generateJson`; after that a failure ends the stream, so one answer never
     * comes from two models.
     */
    async *streamText(
        task: TextTask,
        signal?: AbortSignal,
    ): AsyncGenerator<TextEvent, void> {
        const chain = this.chain(task.task);
        let attempt = 0;
        for (const [position, provider] of chain.entries()) {
            for (let retried = false; ; retried = true) {
                await this.checkCap();
                attempt++;
                const started = Date.now();
                let firstTokenMs: number | undefined;
                let usage: LlmUsage | undefined;
                let logged = false;
                const record = (status: LlmCallStatus) => {
                    logged = true;
                    return this.log.record({
                        requestId: task.requestId,
                        module: task.module,
                        task: task.task,
                        promptVersion: task.promptVersion,
                        provider: provider.id,
                        model: provider.model,
                        inputTokens: usage?.inputTokens ?? 0,
                        outputTokens: usage?.outputTokens ?? 0,
                        latencyMs: Date.now() - started,
                        firstTokenMs,
                        status,
                        attempt,
                        isFallback: position > 0,
                    });
                };

                const deadline = new AbortController();
                const expire = () => deadline.abort();
                const firstTimer = setTimeout(expire, task.firstTokenTimeoutMs);
                const totalTimer = setTimeout(expire, task.timeoutMs);
                const stop = signal
                    ? AbortSignal.any([signal, deadline.signal])
                    : deadline.signal;
                let failure: LlmError;
                try {
                    const request = { ...task.request, signal: stop };
                    stop.throwIfAborted();
                    for await (const chunk of provider.streamText(request)) {
                        stop.throwIfAborted();
                        usage = chunk.usage ?? usage;
                        if (!chunk.text) continue;
                        if (firstTokenMs === undefined) {
                            firstTokenMs = Date.now() - started;
                            clearTimeout(firstTimer);
                            yield {
                                type: 'start',
                                provider: provider.id,
                                model: provider.model,
                            };
                        }
                        yield { type: 'token', text: chunk.text };
                    }
                    if (firstTokenMs === undefined) {
                        throw new LlmError('invalid', 'The model returned no text');
                    }
                    const latencyMs = Date.now() - started;
                    yield {
                        type: 'done',
                        callId: await record('ok'),
                        usage: usage ?? { inputTokens: 0, outputTokens: 0 },
                        latencyMs,
                    };
                    return;
                } catch (error) {
                    if (logged) throw error;
                    if (signal?.aborted) {
                        throw new LlmStreamError('cancelled', await record('error'));
                    }
                    if (deadline.signal.aborted) {
                        failure = new LlmError('timeout', 'The model took too long');
                    } else if (error instanceof LlmError) {
                        failure = error;
                    } else {
                        throw error;
                    }
                    const callId = await record(failure.kind);
                    this.options.onFailure?.(
                        `${provider.id}:${provider.model} attempt ${attempt} ${failure.kind}: ${failure.message}`,
                    );
                    if (firstTokenMs !== undefined) {
                        throw new LlmStreamError('interrupted', callId);
                    }
                } finally {
                    clearTimeout(firstTimer);
                    clearTimeout(totalTimer);
                    // The consumer walked away from the stream.
                    if (!logged) await record('error');
                }

                const wait = retried ? null : this.retryDelay(failure);
                if (wait === null) break;
                if (wait > 0) await this.sleep(wait);
            }
        }
        throw new LlmUnavailableError(
            'all_failed',
            `Every LLM provider for "${task.task}" failed`,
        );
    }

    /** Which models are set up, and for what. */
    configured(): { task: string; provider: string; model: string; fallback: boolean }[] {
        return Object.entries(this.routes).flatMap(([task, chain]) =>
            chain.map((provider, position) => ({
                task,
                provider: provider.id,
                model: provider.model,
                fallback: position > 0,
            })),
        );
    }

    private chain(task: string): readonly LlmProvider[] {
        const chain = this.routes[task] ?? [];
        if (!chain.length) {
            throw new LlmUnavailableError(
                'not_configured',
                `No LLM provider is configured for "${task}"`,
            );
        }
        return chain;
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
