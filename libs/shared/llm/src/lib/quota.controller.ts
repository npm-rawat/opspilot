import { Controller, Get, Inject } from '@nestjs/common';
import { ENV, type Env, RequireRole } from '@opspilot/shared/api-core';
import type { LlmQuota } from '@opspilot/shared/contracts';
import { DATABASE, type Database, llmCalls } from '@opspilot/shared/db';
import { count, gte, sql } from 'drizzle-orm';
import { parseLimits, quota } from './quota';
import type { LlmRouter } from './router';
import { LLM_ROUTER } from './router.token';

@RequireRole('agent')
@Controller('llm')
export class LlmQuotaController {
    constructor(
        @Inject(DATABASE) private readonly db: Database,
        @Inject(LLM_ROUTER) private readonly router: LlmRouter,
        @Inject(ENV) private readonly env: Env,
    ) {}

    @Get('quota')
    async quota(): Promise<LlmQuota> {
        const since = new Date();
        since.setUTCHours(0, 0, 0, 0);
        const tokens = sql`coalesce(sum(${llmCalls.inputTokens} + ${llmCalls.outputTokens}), 0)`;
        const spent = await this.db
            .select({
                provider: llmCalls.provider,
                model: llmCalls.model,
                requests: count(),
                tokens: tokens.mapWith(Number),
            })
            .from(llmCalls)
            .where(gte(llmCalls.createdAt, since))
            .groupBy(llmCalls.provider, llmCalls.model);
        return quota(
            since,
            this.router.configured(),
            spent,
            parseLimits(this.env.LLM_LIMITS),
            this.env.LLM_DAILY_CALL_CAP,
        );
    }
}
