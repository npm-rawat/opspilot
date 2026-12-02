import { Global, Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { Env, loadEnv } from './env';
import { requestId } from './request-id';

export const ENV = Symbol('ENV');

/** Cross-cutting server setup: validated config and JSON logs with a request ID. */
@Global()
@Module({
    imports: [
        LoggerModule.forRootAsync({
            useFactory: () => ({
                pinoHttp: {
                    level: loadEnv().LOG_LEVEL,
                    genReqId: requestId,
                    redact: ['req.headers.authorization', 'req.headers.cookie'],
                },
            }),
        }),
    ],
    providers: [{ provide: ENV, useFactory: (): Env => loadEnv() }],
    exports: [ENV],
})
export class SharedApiCoreModule {}
