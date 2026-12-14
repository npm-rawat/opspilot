import { z } from 'zod';
import { LlmError } from './errors';
import { FakeProvider } from './fake';
import { type LlmCallLog, type LlmCallRecord, LlmRouter } from './router';
import type { LlmProvider } from './types';

const Answer = z.object({ label: z.enum(['a', 'b']) });
const good = { label: 'a' };

/** Answers with each step in turn; an `LlmError` step is thrown. */
function scripted(...steps: unknown[]): FakeProvider {
    return new FakeProvider(() => {
        const step = steps.shift();
        if (step instanceof LlmError) throw step;
        return step;
    });
}

function setup(chain: LlmProvider[], dailyCallCap = 100) {
    const calls: LlmCallRecord[] = [];
    const waits: number[] = [];
    const log: LlmCallLog = {
        record: async (call) => `call-${calls.push(call)}`,
        countSince: async () => calls.length,
    };
    const router = new LlmRouter({ classify: chain }, log, {
        dailyCallCap,
        sleep: async (ms) => void waits.push(ms),
        random: () => 0,
    });
    const run = () =>
        router.generateJson({
            task: 'classify',
            module: 'triage',
            requestId: 'req-1',
            promptVersion: 'v1',
            request: { system: 's', user: 'ticket' },
            jsonSchema: {},
            schema: Answer,
        });
    const statuses = () => calls.map((c) => `${c.status}${c.isFallback ? '*' : ''}`);
    return { run, calls, waits, statuses };
}

const timeout = () => new LlmError('timeout', 'slow');
const serverError = () => new LlmError('error', 'boom', { httpStatus: 500 });
const limited = (retryAfterMs: number) =>
    new LlmError('rate_limited', 'limit', { httpStatus: 429, retryAfterMs });

describe('LlmRouter', () => {
    it('returns the validated answer and logs the call', async () => {
        const { run, calls } = setup([scripted(good)]);
        await expect(run()).resolves.toMatchObject({ data: good, callId: 'call-1' });
        expect(calls).toEqual([
            expect.objectContaining({
                requestId: 'req-1',
                module: 'triage',
                task: 'classify',
                promptVersion: 'v1',
                status: 'ok',
                attempt: 1,
                isFallback: false,
                inputTokens: 100,
                outputTokens: 200,
            }),
        ]);
    });

    it('retries an invalid answer once, telling the model what was wrong', async () => {
        const provider = scripted({ label: 'z' }, good);
        const { run, statuses } = setup([provider]);
        await run();
        expect(statuses()).toEqual(['invalid', 'ok']);
        expect(provider.requests[1].user).toMatch(/ticket[\s\S]*rejected[\s\S]*label/);
    });

    it('falls back after a timeout and one retry', async () => {
        const { run, calls, statuses } = setup([
            scripted(timeout(), timeout()),
            scripted(good),
        ]);
        await run();
        expect(statuses()).toEqual(['timeout', 'timeout', 'ok*']);
        expect(calls.map((c) => c.attempt)).toEqual([1, 2, 3]);
    });

    it('waits out a short rate limit', async () => {
        const { run, waits, statuses } = setup([scripted(limited(2000), good)]);
        await run();
        expect(waits).toEqual([2000]);
        expect(statuses()).toEqual(['rate_limited', 'ok']);
    });

    it('falls back at once from a long rate limit', async () => {
        const { run, waits, statuses } = setup([
            scripted(limited(60_000)),
            scripted(good),
        ]);
        await run();
        expect(waits).toEqual([]);
        expect(statuses()).toEqual(['rate_limited', 'ok*']);
    });

    it('backs off before retrying a server error', async () => {
        const { run, waits } = setup([scripted(serverError(), good)]);
        await run();
        expect(waits).toEqual([500]);
    });

    it('does not retry a rejected request such as a bad key', async () => {
        const badKey = new LlmError('error', 'bad key', { httpStatus: 401 });
        const { run, statuses } = setup([scripted(badKey), scripted(good)]);
        await run();
        expect(statuses()).toEqual(['error', 'ok*']);
    });

    it('gives up when every provider has failed', async () => {
        const { run, statuses } = setup([
            scripted(serverError(), serverError()),
            scripted({}, {}),
        ]);
        await expect(run()).rejects.toMatchObject({ reason: 'all_failed' });
        expect(statuses()).toEqual(['error', 'error', 'invalid*', 'invalid*']);
    });

    it('says so when no provider is configured', async () => {
        await expect(setup([]).run()).rejects.toMatchObject({
            reason: 'not_configured',
        });
    });

    it('stops at the daily cap, also between retries', async () => {
        const { run, calls } = setup([scripted(timeout(), good)], 1);
        await expect(run()).rejects.toMatchObject({ reason: 'daily_cap' });
        expect(calls).toHaveLength(1);
    });
});

describe('LlmRouter.streamText', () => {
    /** A provider whose stream does what `write` does. */
    const writer = (write: () => Iterable<string> | string) => new FakeProvider(write);
    const failing = (error: Error, ...before: string[]) =>
        writer(function* () {
            yield* before;
            throw error;
        });

    function start(chain: LlmProvider[], firstTokenTimeoutMs = 1000) {
        const calls: LlmCallRecord[] = [];
        const log: LlmCallLog = {
            record: async (call) => `call-${calls.push(call)}`,
            countSince: async () => calls.length,
        };
        const router = new LlmRouter({ draft: chain }, log, {
            dailyCallCap: 100,
            sleep: async () => undefined,
            random: () => 0,
        });
        const stream = (signal?: AbortSignal) =>
            router.streamText(
                {
                    task: 'draft',
                    module: 'triage',
                    requestId: 'req-1',
                    promptVersion: 'v1',
                    request: { system: 's', user: 'u' },
                    firstTokenTimeoutMs,
                    timeoutMs: 5000,
                },
                signal,
            );
        return { stream, calls };
    }

    const drain = async (events: AsyncIterable<unknown>, seen: unknown[] = []) => {
        for await (const event of events) seen.push(event);
        return seen;
    };

    it('streams the text and logs the time to the first piece', async () => {
        const { stream, calls } = start([writer(() => ['Hi ', 'there'])]);
        expect(await drain(stream())).toEqual([
            { type: 'start', provider: 'fake', model: 'fake-1' },
            { type: 'token', text: 'Hi ' },
            { type: 'token', text: 'there' },
            expect.objectContaining({ type: 'done', callId: 'call-1' }),
        ]);
        expect(calls[0]).toMatchObject({ status: 'ok', outputTokens: 200 });
        expect(calls[0].firstTokenMs).toBeGreaterThanOrEqual(0);
    });

    it('falls back while nothing has been written', async () => {
        const { stream, calls } = start([
            failing(serverError()),
            writer(() => 'from the second'),
        ]);
        const events = await drain(stream());
        expect(events).toContainEqual({ type: 'token', text: 'from the second' });
        expect(calls.map((c) => `${c.status}${c.isFallback ? '*' : ''}`)).toEqual([
            'error',
            'error',
            'ok*',
        ]);
    });

    it('never switches model once text has been sent', async () => {
        const second = writer(() => 'other');
        const { stream, calls } = start([failing(serverError(), 'Half '), second]);
        const seen: unknown[] = [];
        await expect(drain(stream(), seen)).rejects.toMatchObject({
            reason: 'interrupted',
            callId: 'call-1',
        });
        expect(seen).toContainEqual({ type: 'token', text: 'Half ' });
        expect(second.requests).toHaveLength(0);
        expect(calls).toHaveLength(1);
    });

    it('logs a cancelled stream once and stops', async () => {
        const { stream, calls } = start([writer(() => ['one', 'two'])]);
        const stop = new AbortController();
        const run = async () => {
            for await (const event of stream(stop.signal)) {
                if (event.type === 'token') stop.abort();
            }
        };
        await expect(run()).rejects.toMatchObject({ reason: 'cancelled' });
        expect(calls.map((c) => c.status)).toEqual(['error']);
    });

    it('logs a stream its consumer walks away from', async () => {
        const { stream, calls } = start([writer(() => ['one', 'two'])]);
        for await (const event of stream()) if (event.type === 'token') break;
        expect(calls.map((c) => c.status)).toEqual(['error']);
    });

    it('gives up on a provider that does not start writing', async () => {
        const silent: LlmProvider = {
            id: 'fake',
            model: 'silent',
            generateJson: async () => Promise.reject(timeout()),
            async *streamText({ signal }) {
                await new Promise((_, reject) =>
                    signal?.addEventListener('abort', () => reject(new Error('aborted'))),
                );
                yield { text: 'never reached' };
            },
        };
        const { stream, calls } = start([silent], 5);
        await expect(drain(stream())).rejects.toMatchObject({ reason: 'all_failed' });
        expect(calls.map((c) => c.status)).toEqual(['timeout', 'timeout']);
    });
});
