/** An in-memory Postgres (PGlite) with the real migrations and demo data. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { CORE_MIGRATIONS } from '@opspilot/shared/db';
import { TRIAGE_MIGRATIONS } from '@opspilot/triage/api';
import { DemoDataset } from '@opspilot/triage/contracts';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';

const ROOT = resolve(__dirname, '../../../../..');

export function demoFixture(): DemoDataset {
    const json = readFileSync(resolve(ROOT, 'data/demo.json'), 'utf8');
    return DemoDataset.parse(JSON.parse(json));
}

export async function createTestDatabase() {
    const client = new PGlite();
    const db = drizzle(client);
    for (const { folder, table } of [CORE_MIGRATIONS, TRIAGE_MIGRATIONS]) {
        await migrate(db, {
            migrationsFolder: resolve(ROOT, folder),
            migrationsTable: table,
        });
    }
    return { db, close: () => client.close() };
}
