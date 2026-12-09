import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { DEMO_USERS, Role } from '@opspilot/shared/contracts';
import { AuthGuard } from './auth.guard';
import { RequireRole } from './decorators';

class Routes {
    @RequireRole('admin')
    adminOnly(): void {
        return;
    }
}

describe('AuthGuard on an admin route', () => {
    const jwt = new JwtService({ secret: 'x'.repeat(32) });
    const guard = new AuthGuard(new Reflector(), jwt);

    const attempt = async (role: Role) => {
        const { id, name } = DEMO_USERS[role];
        const token = await jwt.signAsync({ sub: id, name, role });
        const request = { headers: { authorization: `Bearer ${token}` } };
        return guard.canActivate({
            getHandler: () => Routes.prototype.adminOnly,
            getClass: () => Routes,
            switchToHttp: () => ({ getRequest: () => request }),
        } as unknown as ExecutionContext);
    };

    it('lets an admin through', async () => {
        await expect(attempt('admin')).resolves.toBe(true);
    });

    it('turns an agent away', async () => {
        await expect(attempt('agent')).rejects.toMatchObject({ status: 403 });
    });
});
