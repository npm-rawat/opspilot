import { existsSync } from 'node:fs';
import { loadEnv } from '@opspilot/shared/api-core';

/** Reads `.env` when present; hosts and CI provide real environment variables. */
export function databaseUrl(): string {
    if (existsSync('.env')) process.loadEnvFile('.env');
    return loadEnv().DATABASE_URL;
}
