import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { ENV, type Env } from '@opspilot/shared/api-core';
import { Logger } from 'nestjs-pino';
import type { Pool } from 'pg';
import { createDatabase } from './client';

/** Inject with `@Inject(DATABASE) db: Database`. */
export const DATABASE = Symbol('DATABASE');
const CONNECTION = Symbol('CONNECTION');

type Connection = ReturnType<typeof createDatabase>;

@Global()
@Module({
    providers: [
        {
            provide: CONNECTION,
            inject: [ENV, Logger],
            useFactory: (env: Env, logger: Logger): Connection => {
                const connection = createDatabase(env.DATABASE_URL);
                // Without a listener, an error on an idle client ends the process.
                connection.pool.on('error', (error) =>
                    logger.error({ err: error }, 'Postgres pool error'),
                );
                return connection;
            },
        },
        {
            provide: DATABASE,
            inject: [CONNECTION],
            useFactory: (connection: Connection) => connection.db,
        },
    ],
    exports: [DATABASE],
})
export class SharedDbModule implements OnApplicationShutdown {
    constructor(@Inject(CONNECTION) private readonly connection: { pool: Pool }) {}

    async onApplicationShutdown(): Promise<void> {
        await this.connection.pool.end();
    }
}
