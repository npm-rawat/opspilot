import { FakeProvider, LlmError, type LlmRequest } from '@opspilot/shared/llm';
import { assemble } from './assemble';
import { CheckpointEntry, generateTexts, QuotaExhausted } from './generate';
import { planSet } from './plan';
import { checkTicket, DuplicateIndex } from './quality';
import { Throttle } from './throttle';

let counter = 0;
const word = () => `w${(counter++).toString(36)}`;
const text = () => ({
    subject: `Subject ${word()} ${word()}`,
    body: Array.from({ length: 30 }, word).join(' '),
    summary: `Customer reports ${word()} ${word()}.`,
});

/** Writes one distinct ticket for every item in the prompt. */
const answer = (req: LlmRequest) => ({
    tickets: req.user
        .split('\n')
        .slice(1)
        .map((line) => ({ n: JSON.parse(line).n, ...text() })),
});

function run(provider: FakeProvider, saved: CheckpointEntry[] = []) {
    const store = [...saved];
    const promise = generateTexts({
        slots: planSet('dev'),
        provider,
        saved,
        save: (entry) => store.push(entry),
        record: () => undefined,
        throttle: new Throttle(
            { requestsPerMinute: 1000, tokensPerMinute: 1_000_000 },
            async () => undefined,
        ),
        log: () => undefined,
        sleep: async () => undefined,
    });
    return { promise, store };
}

describe('generateTexts', () => {
    it('fills every slot and produces a valid fixture', async () => {
        const provider = new FakeProvider(answer);
        const texts = await run(provider).promise;
        expect(provider.requests).toHaveLength(2);
        expect(() => assemble('dev', texts)).not.toThrow();
    });

    it('resumes from the checkpoint without calling the model', async () => {
        const first = run(new FakeProvider(answer));
        await first.promise;
        const provider = new FakeProvider(answer);
        await run(provider, first.store).promise;
        expect(provider.requests).toHaveLength(0);
    });

    it('asks again for slots it rejected', async () => {
        let calls = 0;
        const provider = new FakeProvider((req) => {
            const good = answer(req);
            if (calls++ === 0) good.tickets[0].body = 'write to someone@real.test please';
            return good;
        });
        const texts = await run(provider).promise;
        expect(texts.size).toBe(20);
        expect(provider.requests).toHaveLength(3);
    });

    it('stops when the daily quota is spent', async () => {
        const provider = new FakeProvider(() => {
            throw new LlmError('rate_limited', 'daily limit', {
                retryAfterMs: 3_600_000,
            });
        });
        await expect(run(provider).promise).rejects.toThrow(QuotaExhausted);
    });
});

describe('checkTicket', () => {
    it('rejects near copies', () => {
        const index = new DuplicateIndex();
        const ticket = text();
        index.add(ticket);
        const copy = { ...ticket, body: `${ticket.body} thanks` };
        expect(checkTicket(copy, index)).toEqual({ ok: false, reason: 'near duplicate' });
    });
});

describe('Throttle', () => {
    it('waits until the minute window has room', async () => {
        let now = 0;
        const throttle = new Throttle(
            { requestsPerMinute: 30, tokensPerMinute: 8000 },
            async (ms) => void (now += ms),
            () => now,
        );
        throttle.record(5000);
        await throttle.waitFor(5000);
        expect(now).toBeGreaterThanOrEqual(60_000);
    });
});
