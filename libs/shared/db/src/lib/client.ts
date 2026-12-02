import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

/** Any Drizzle Postgres database: node-postgres in the app, PGlite in tests. */
export type Database = PgDatabase<PgQueryResultHKT, Record<string, never>>;

/** The pool connects lazily, on the first query. */
export function createDatabase(connectionString: string) {
    const pool = new Pool({ connectionString, max: 5, connectionTimeoutMillis: 10_000 });
    return { db: drizzle(pool), pool };
}
