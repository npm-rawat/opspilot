import { defineConfig } from 'drizzle-kit';

/** Paths are relative to the workspace root. */
export default defineConfig({
    dialect: 'postgresql',
    schema: './libs/triage/api/src/lib/db/schema.ts',
    out: './libs/triage/api/migrations',
});
