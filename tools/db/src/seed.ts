/** `pnpm db:seed`: replaces the demo data with `data/demo.json`. No LLM key needed. */
import { readFileSync } from 'node:fs';
import { createDatabase } from '@opspilot/shared/db';
import { seedDemoData } from '@opspilot/triage/api';
import { databaseUrl } from './env';

async function main(): Promise<void> {
    const fixture: unknown = JSON.parse(readFileSync('data/demo.json', 'utf8'));
    const { db, pool } = createDatabase(databaseUrl());
    try {
        const { customers, tickets, triageResults } = await seedDemoData(db, fixture);
        console.log(
            `Seeded ${tickets} tickets, ${customers} customers, ${triageResults} triage results`,
        );
    } finally {
        await pool.end();
    }
}

main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
});
