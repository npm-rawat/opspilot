/**
 * Each owner of tables keeps its own migrations and journal table, so a new module
 * never edits another module's history. Folders are relative to the workspace root.
 */
export interface MigrationSet {
    folder: string;
    table: string;
}

export const CORE_MIGRATIONS: MigrationSet = {
    folder: 'libs/shared/db/migrations',
    table: '__migrations_core',
};
