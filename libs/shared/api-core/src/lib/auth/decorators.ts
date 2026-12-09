import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Role, User } from '@opspilot/shared/contracts';

export const IS_PUBLIC = 'auth:public';
export const REQUIRED_ROLE = 'auth:role';

/** Opens a route. Every other route needs a token. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** `admin` limits a route to admins. Admins also pass `agent` routes. */
export const RequireRole = (role: Role) => SetMetadata(REQUIRED_ROLE, role);

export const CurrentUser = createParamDecorator(
    (_: unknown, context: ExecutionContext): User =>
        context.switchToHttp().getRequest<{ user: User }>().user,
);

/** The ID that logs and error responses carry. */
export const RequestId = createParamDecorator(
    (_: unknown, context: ExecutionContext): string =>
        String(context.switchToHttp().getRequest<{ id?: unknown }>().id ?? ''),
);
