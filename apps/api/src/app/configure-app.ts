import type { INestApplication } from '@nestjs/common';
import { ENV, type Env } from '@opspilot/shared/api-core';
import { Logger } from 'nestjs-pino';

export const API_PREFIX = 'api/v1';

/** Setup shared by the real server and the HTTP tests. */
export function configureApp(app: INestApplication): Env {
    const env = app.get<Env>(ENV);
    app.useLogger(app.get(Logger));
    app.setGlobalPrefix(API_PREFIX);
    app.enableCors({ origin: env.WEB_ORIGIN });
    app.enableShutdownHooks();
    return env;
}
