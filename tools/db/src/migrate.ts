/** `pnpm db:migrate`: applies every module's migrations, core first. */
import { CORE_MIGRATIONS, createDatabase } from '@opspilot/shared/db';
import { TRIAGE_MIGRATIONS } from '@opspilot/triage/api';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { databaseUrl } from './env';

async function main(): Promise<void> {
    const { db, pool } = createDatabase(databaseUrl());
    try {
        // A new module adds its set here, after the sets it references.
        for (const { folder, table } of [CORE_MIGRATIONS, TRIAGE_MIGRATIONS]) {
            await migrate(db, { migrationsFolder: folder, migrationsTable: table });
            console.log(`Applied ${folder}`);
        }
    } finally {
        await pool.end();
    }
}

main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
});
