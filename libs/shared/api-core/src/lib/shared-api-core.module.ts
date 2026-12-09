import { Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { LoggerModule } from 'nestjs-pino';
import { AuthController } from './auth/auth.controller';
import { AuthGuard } from './auth/auth.guard';
import { Env, loadEnv } from './env';
import { ENV } from './env.token';
import { ApiExceptionFilter } from './errors/api-exception.filter';
import { requestId } from './request-id';

/**
 * Cross-cutting server setup: validated config, JSON logs with a request ID, one
 * error shape and demo-role authentication.
 */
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
    controllers: [AuthController],
    providers: [
        { provide: ENV, useFactory: (): Env => loadEnv() },
        {
            provide: JwtService,
            inject: [ENV],
            useFactory: (env: Env) =>
                new JwtService({
                    secret: env.JWT_SECRET,
                    signOptions: { algorithm: 'HS256', expiresIn: env.JWT_TTL_SECONDS },
                    verifyOptions: { algorithms: ['HS256'] },
                }),
        },
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_FILTER, useClass: ApiExceptionFilter },
    ],
    exports: [ENV],
})
export class SharedApiCoreModule {}
