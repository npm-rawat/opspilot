import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Role, User } from '@opspilot/shared/contracts';
import { z } from 'zod';
import { ApiException } from '../errors/api-exception';
import { IS_PUBLIC, REQUIRED_ROLE } from './decorators';

export const TokenClaims = z.object({ sub: z.uuid(), name: z.string(), role: Role });

/** Global guard: routes are closed unless marked `@Public()`. */
@Injectable()
export class AuthGuard implements CanActivate {
    constructor(
        private readonly reflector: Reflector,
        private readonly jwt: JwtService,
    ) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const targets = [context.getHandler(), context.getClass()];
        if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

        const request = context
            .switchToHttp()
            .getRequest<{ headers: { authorization?: string }; user?: User }>();
        const user = await this.verify(request.headers.authorization);
        const required = this.reflector.getAllAndOverride<Role>(REQUIRED_ROLE, targets);
        if (required === 'admin' && user.role !== 'admin') {
            throw new ApiException(
                HttpStatus.FORBIDDEN,
                'forbidden',
                'This needs the admin role',
            );
        }
        request.user = user;
        return true;
    }

    private async verify(header: string | undefined): Promise<User> {
        const [scheme, token] = header?.split(' ') ?? [];
        if (scheme?.toLowerCase() === 'bearer' && token) {
            const claims = await this.jwt
                .verifyAsync(token)
                .then((payload: unknown) => TokenClaims.parse(payload))
                .catch(() => null);
            if (claims) return { id: claims.sub, name: claims.name, role: claims.role };
        }
        throw new ApiException(
            HttpStatus.UNAUTHORIZED,
            'unauthorized',
            'Sign in to continue',
        );
    }
}
