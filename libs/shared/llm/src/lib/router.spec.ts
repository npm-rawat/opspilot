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
