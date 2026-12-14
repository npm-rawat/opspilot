import { Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { LoggerModule } from 'nestjs-pino';
import { AuthController } from './auth/auth.controller';
import { AuthGuard } from './auth/auth.guard';
import { Env, loadEnv } from './env';
import { ENV } from './env.token';
import { ApiExceptionFilter } from './errors/api-exception.filter';
import { IpRateLimiter } from './rate-limit/ip-rate-limiter';
import { LlmAllowanceController } from './rate-limit/llm-allowance.controller';
import { requestId } from './request-id';

/**
 * Cross-cutting server setup: validated config, JSON logs with a request ID, one
 * error shape, demo-role authentication and the per-IP limit on AI routes.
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
    controllers: [AuthController, LlmAllowanceController],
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
        // One instance, so every route counts against the same allowance.
        {
            provide: IpRateLimiter,
            inject: [ENV],
            useFactory: (env: Env) =>
                new IpRateLimiter({
                    perMinute: env.LLM_IP_CALLS_PER_MINUTE,
                    perDay: env.LLM_IP_CALLS_PER_DAY,
                }),
        },
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_FILTER, useClass: ApiExceptionFilter },
    ],
    exports: [ENV, IpRateLimiter],
})
export class SharedApiCoreModule {}
