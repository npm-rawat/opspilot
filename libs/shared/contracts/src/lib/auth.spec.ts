import { DEMO_USERS, DemoLoginRequest, Role, User } from './auth';

describe('auth contracts', () => {
    it('has one valid demo user per role', () => {
        for (const role of Role.options) {
            expect(User.parse(DEMO_USERS[role]).role).toBe(role);
        }
    });

    it('rejects unknown roles and extra fields', () => {
        expect(DemoLoginRequest.safeParse({ role: 'root' }).success).toBe(false);
        expect(DemoLoginRequest.safeParse({ role: 'agent', sub: 'x' }).success).toBe(
            false,
        );
    });
});
