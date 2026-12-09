import { Logger, Module } from '@nestjs/common';
import { ENV, type Env } from '@opspilot/shared/api-core';
import { DATABASE, type Database } from '@opspilot/shared/db';
import { DbCallLog } from './db-call-log';
import { createProviderChain } from './factory';
import { LlmRouter } from './router';

/** Inject with `@Inject(LLM_ROUTER) router: LlmRouter`. */
export const LLM_ROUTER = Symbol('LLM_ROUTER');

/** Needs the global `SharedApiCoreModule` and `SharedDbModule` in the application. */
@Module({
    providers: [
        {
            provide: LLM_ROUTER,
            inject: [ENV, DATABASE],
            useFactory: (env: Env, db: Database): LlmRouter => {
                const logger = new Logger('Llm');
                const keys = {
                    GEMINI_API_KEY: env.GEMINI_API_KEY,
                    GROQ_API_KEY: env.GROQ_API_KEY,
                };
                const chain = (specs: string) =>
                    createProviderChain(specs, keys, (spec, reason) =>
                        logger.warn(`Skipping ${spec}: ${reason}`),
                    );
                return new LlmRouter(
                    { classify: chain(env.LLM_CLASSIFY) },
                    new DbCallLog(db),
                    {
                        dailyCallCap: env.LLM_DAILY_CALL_CAP,
                        onFailure: (message) => logger.warn(message),
                    },
                );
            },
        },
    ],
    exports: [LLM_ROUTER],
})
export class SharedLlmModule {}
