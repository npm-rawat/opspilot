import { Logger, Module } from '@nestjs/common';
import { ENV, type Env } from '@opspilot/shared/api-core';
import { DATABASE, type Database } from '@opspilot/shared/db';
import { DbCallLog } from './db-call-log';
import { createProviderChain } from './factory';
import { LlmQuotaController } from './quota.controller';
import { LlmRouter } from './router';
import { LLM_ROUTER } from './router.token';

/** Needs the global `SharedApiCoreModule` and `SharedDbModule` in the application. */
@Module({
    controllers: [LlmQuotaController],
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
                    { classify: chain(env.LLM_CLASSIFY), draft: chain(env.LLM_DRAFT) },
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
