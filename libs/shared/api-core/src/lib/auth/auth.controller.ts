import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
    DEMO_USERS,
    DemoLoginRequest,
    type DemoLoginResponse,
} from '@opspilot/shared/contracts';
import { ZodPipe } from '../errors/zod.pipe';
import { Public } from './decorators';

@Controller('auth')
export class AuthController {
    constructor(private readonly jwt: JwtService) {}

    /** Demo sign-in: no password, only a choice between the two demo accounts. */
    @Public()
    @Post('demo')
    @HttpCode(200)
    async demo(
        @Body(new ZodPipe(DemoLoginRequest)) { role }: DemoLoginRequest,
    ): Promise<DemoLoginResponse> {
        const user = DEMO_USERS[role];
        const token = await this.jwt.signAsync({
            sub: user.id,
            name: user.name,
            role: user.role,
        });
        const { exp } = this.jwt.decode<{ exp: number }>(token);
        return { token, expiresAt: new Date(exp * 1000).toISOString(), user };
    }
}
