/** Writes text for planned slots in batches. Throttled to quota and resumable. */
import { createHash } from 'node:crypto';
import { LlmError, type LlmProvider, type LlmResult } from '@opspilot/shared/llm';
import type { Slot } from './plan';
import {
    BATCH_JSON_SCHEMA,
    buildUserPrompt,
    GeneratedBatch,
    SYSTEM_PROMPT,
} from './prompt';
import { checkTicket, DuplicateIndex, TicketText } from './quality';
import type { Throttle } from './throttle';

export interface CheckpointEntry {
    key: string;
    /** Hash of the planned slot: changing the plan invalidates saved text. */
    fingerprint: string;
    text: TicketText;
}

export interface CallRecord {
    at: string;
    provider: string;
    model: string;
    status: 'ok' | LlmError['kind'];
    latencyMs: number;
    inputTokens: number;
    outputTokens: number;
    accepted: number;
    requested: number;
}

export interface GenerateOptions {
    slots: readonly Slot[];
    provider: LlmProvider;
    saved: readonly CheckpointEntry[];
    save: (entry: CheckpointEntry) => void;
    record: (call: CallRecord) => void;
    throttle: Throttle;
    log: (message: string) => void;
    sleep: (ms: number) => Promise<void>;
    batchSize?: number;
}

/** A longer wait means the daily quota is spent: stop and resume later. */
const MAX_WAIT_MS = 5 * 60_000;
const MAX_FAILED_BATCHES = 5;
const ESTIMATED_BATCH_TOKENS = 4000;

export function fingerprint(slot: Slot): string {
    const { key, channel, plan, labels, hardCase, topic, secondTopic } = slot;
    const planned = [key, channel, plan, labels, hardCase, topic, secondTopic];
    return createHash('sha256')
        .update(JSON.stringify(planned))
        .digest('hex')
        .slice(0, 16);
}

export class QuotaExhausted extends Error {}

export async function generateTexts(
    options: GenerateOptions,
): Promise<Map<string, TicketText>> {
    const { slots, provider, throttle, log, sleep, batchSize = 10 } = options;
    const done = new Map<string, TicketText>();
    const index = new DuplicateIndex();
    const saved = new Map(options.saved.map((entry) => [entry.key, entry]));
    for (const slot of slots) {
        const entry = saved.get(slot.key);
        if (entry?.fingerprint !== fingerprint(slot)) continue;
        done.set(slot.key, entry.text);
        index.add(entry.text);
    }
    if (done.size) log(`Resuming: ${done.size} of ${slots.length} already written`);

    // Rejected slots go to the back, so one awkward slot cannot stall the run.
    const queue = slots.filter((slot) => !done.has(slot.key));
    let failures = 0;
    let estimate = ESTIMATED_BATCH_TOKENS;

    while (queue.length) {
        const batch = queue.slice(0, batchSize);
        await throttle.waitFor(estimate);
        const started = Date.now();
        let result: LlmResult<unknown>;
        try {
            result = await provider.generateJson(
                {
                    system: SYSTEM_PROMPT,
                    user: buildUserPrompt(batch),
                    temperature: 0.9,
                    maxOutputTokens: 4000,
                    reasoningEffort: 'low',
                    timeoutMs: 90_000,
                },
                BATCH_JSON_SCHEMA,
            );
        } catch (error) {
            if (!(error instanceof LlmError)) throw error;
            options.record(
                call(provider, error.kind, Date.now() - started, batch.length),
            );
            log(`Call failed (${error.kind}): ${error.message}`);
            if (error.kind === 'rate_limited') {
                const wait = error.details.retryAfterMs ?? 60_000;
                if (wait > MAX_WAIT_MS) {
                    throw new QuotaExhausted(
                        `Rate limited for ${Math.ceil(wait / 60_000)} minutes. Run again later to resume.`,
                    );
                }
                await sleep(wait + 1000);
            } else {
                const status = error.details.httpStatus;
                if (status === 401 || status === 403 || status === 404) throw error;
                if (++failures >= MAX_FAILED_BATCHES) throw error;
                await sleep(2000 * failures);
            }
            continue;
        }

        const tokens = result.usage.inputTokens + result.usage.outputTokens;
        throttle.record(tokens);
        estimate = tokens;

        const parsed = GeneratedBatch.safeParse(result.data);
        const rejected: string[] = [];
        let accepted = 0;
        for (const item of parsed.success ? parsed.data.tickets : []) {
            const slot = batch[item.n - 1];
            if (!slot || done.has(slot.key)) continue;
            const checked = checkTicket(item, index);
            if (!checked.ok) {
                rejected.push(`${slot.key} ${checked.reason}`);
                continue;
            }
            index.add(checked.text);
            done.set(slot.key, checked.text);
            options.save({
                key: slot.key,
                fingerprint: fingerprint(slot),
                text: checked.text,
            });
            accepted++;
        }

        options.record({
            ...call(
                provider,
                parsed.success ? 'ok' : 'invalid',
                result.latencyMs,
                batch.length,
            ),
            inputTokens: result.usage.inputTokens,
            outputTokens: result.usage.outputTokens,
            accepted,
        });
        queue.splice(0, batch.length);
        queue.push(...batch.filter((slot) => !done.has(slot.key)));
        log(
            `${done.size}/${slots.length} written | +${accepted}/${batch.length} | ` +
                `${tokens} tokens | ${result.latencyMs} ms` +
                (rejected.length ? ` | rejected: ${rejected.join(', ')}` : ''),
        );

        failures = accepted ? 0 : failures + 1;
        if (failures >= MAX_FAILED_BATCHES) {
            throw new Error(`${failures} batches in a row produced nothing usable`);
        }
    }
    return done;
}

function call(
    provider: LlmProvider,
    status: CallRecord['status'],
    latencyMs: number,
    requested: number,
): CallRecord {
    return {
        at: new Date().toISOString(),
        provider: provider.id,
        model: provider.model,
        status,
        latencyMs,
        inputTokens: 0,
        outputTokens: 0,
        accepted: 0,
        requested,
    };
}
