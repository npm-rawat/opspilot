/**
 * `pnpm data:generate [--set demo|dev|eval]`
 * Progress is kept in `tmp/data-gen/`, so an interrupted run resumes where it stopped.
 */
import {
    appendFileSync,
    existsSync,
    mkdirSync,
    readFileSync,
    writeFileSync,
} from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { createProvider } from '@opspilot/shared/llm';
import { assemble } from './assemble';
import { generateTexts, QuotaExhausted, type CheckpointEntry } from './generate';
import { planDemo, planSet, SET_SIZES, type SetName } from './plan';
import { Throttle } from './throttle';

const WORK_DIR = 'tmp/data-gen';
const CHECKPOINT = `${WORK_DIR}/accepted.jsonl`;
const CALL_LOG = `${WORK_DIR}/llm-calls.jsonl`;
const DEFAULT_MODEL = 'groq:openai/gpt-oss-120b';

function readCheckpoint(): CheckpointEntry[] {
    if (!existsSync(CHECKPOINT)) return [];
    return readFileSync(CHECKPOINT, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as CheckpointEntry);
}

async function main(): Promise<void> {
    if (existsSync('.env')) process.loadEnvFile('.env');
    const { values } = parseArgs({ options: { set: { type: 'string' } } });
    const all = Object.keys(SET_SIZES) as SetName[];
    const sets = values.set ? all.filter((name) => name === values.set) : all;
    if (!sets.length) throw new Error(`--set must be one of ${all.join(', ')}`);

    const env = process.env;
    const provider = createProvider(env['LLM_DATAGEN'] || DEFAULT_MODEL);
    const throttle = new Throttle(
        {
            requestsPerMinute: Number(env['LLM_DATAGEN_RPM'] || 25),
            tokensPerMinute: Number(env['LLM_DATAGEN_TPM'] || 7500),
        },
        (ms) => sleep(ms),
    );
    mkdirSync(WORK_DIR, { recursive: true });
    mkdirSync('data', { recursive: true });

    // Every set shares one duplicate index, so plan them together and demo first.
    const slots = all.flatMap((name) =>
        name === 'demo' ? planDemo().slots : planSet(name),
    );
    const wanted = slots.filter((slot) =>
        sets.some((name) => slot.key.startsWith(`${name}-`)),
    );

    const texts = await generateTexts({
        slots: wanted,
        provider,
        throttle,
        saved: readCheckpoint(),
        save: (entry) => appendFileSync(CHECKPOINT, `${JSON.stringify(entry)}\n`),
        record: (call) => appendFileSync(CALL_LOG, `${JSON.stringify(call)}\n`),
        log: (message) => console.log(message),
        sleep: (ms) => sleep(ms),
    });

    for (const name of sets) {
        const path = `data/${name}.json`;
        writeFileSync(path, `${JSON.stringify(assemble(name, texts), null, 4)}\n`);
        console.log(`Wrote ${path}`);
    }
}

main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = error instanceof QuotaExhausted ? 2 : 1;
});
