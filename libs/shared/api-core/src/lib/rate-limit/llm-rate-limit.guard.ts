import type { IncomingMessage, ServerResponse } from 'node:http';
import {
    applyDecorators,
    CanActivate,
    ExecutionContext,
    HttpStatus,
    Inject,
    Injectable,
    UseGuards,
} from '@nestjs/common';
import type { Env } from '../env';
import { ENV } from '../env.token';
import { ApiException } from '../errors/api-exception';
import { clientIp } from './client-ip';
import { IpRateLimiter } from './ip-rate-limiter';

@Injectable()
export class LlmRateLimitGuard implements CanActivate {
    constructor(
        private readonly limiter: IpRateLimiter,
        @Inject(ENV) private readonly env: Env,
    ) {}

    canActivate(context: ExecutionContext): boolean {
        const http = context.switchToHttp();
        const request = http.getRequest<IncomingMessage>();
        const wait = this.limiter.take(clientIp(request, this.env.CLIENT_IP_HEADER));
        if (!wait) return true;
        http.getResponse<ServerResponse>().setHeader(
            'retry-after',
            Math.ceil(wait / 1000),
        );
        throw new ApiException(
            HttpStatus.TOO_MANY_REQUESTS,
            'rate_limited',
            `Too many AI requests from your network. Try again in ${duration(wait)}.`,
        );
    }
}

function duration(ms: number): string {
    const seconds = Math.ceil(ms / 1000);
    const [value, unit] =
        seconds < 60
            ? [seconds, 'second']
            : seconds < 3600
              ? [Math.ceil(seconds / 60), 'minute']
              : [Math.ceil(seconds / 3600), 'hour'];
    return `${value} ${unit}${value === 1 ? '' : 's'}`;
}

/**
 * Counts the route against the caller's AI allowance, which all such routes share.
 * Put it on every route that calls an LLM.
 */
export const LlmRateLimit = () => applyDecorators(UseGuards(LlmRateLimitGuard));
