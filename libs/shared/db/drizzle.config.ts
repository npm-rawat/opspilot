import { defineConfig } from 'drizzle-kit';

/** Paths are relative to the workspace root. */
export default defineConfig({
    dialect: 'postgresql',
    schema: './libs/shared/db/src/schema.ts',
    out: './libs/shared/db/migrations',
});
