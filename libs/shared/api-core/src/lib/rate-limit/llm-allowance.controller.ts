import type { IncomingMessage } from 'node:http';
import { Controller, Get, Inject, Req } from '@nestjs/common';
import type { LlmAllowance } from '@opspilot/shared/contracts';
import { RequireRole } from '../auth/decorators';
import type { Env } from '../env';
import { ENV } from '../env.token';
import { clientIp } from './client-ip';
import { IpRateLimiter } from './ip-rate-limiter';

/** Lets the web app stop a batch before the limit does. */
@RequireRole('agent')
@Controller('llm')
export class LlmAllowanceController {
    constructor(
        private readonly limiter: IpRateLimiter,
        @Inject(ENV) private readonly env: Env,
    ) {}

    @Get('allowance')
    allowance(@Req() request: IncomingMessage): LlmAllowance {
        const { limit, remaining, wait } = this.limiter.allowance(
            clientIp(request, this.env.CLIENT_IP_HEADER),
        );
        return { limit, remaining, retryAfterSeconds: Math.ceil(wait / 1000) };
    }
}
