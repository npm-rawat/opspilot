import type { MigrationSet } from '@opspilot/shared/db';

/** Applied after the core migrations: these tables reference core tables. */
export const TRIAGE_MIGRATIONS: MigrationSet = {
    folder: 'libs/triage/api/migrations',
    table: '__migrations_triage',
};
