import { z } from 'zod';

export const Role = z.enum(['agent', 'admin']);
export type Role = z.infer<typeof Role>;

export const User = z.object({ id: z.uuid(), name: z.string(), role: Role });
export type User = z.infer<typeof User>;

/** The two accounts behind demo sign-in. Seeding inserts these rows. */
export const DEMO_USERS: Readonly<Record<Role, User>> = {
    agent: {
        id: '00000000-0000-4000-8000-000000000001',
        name: 'Demo Agent',
        role: 'agent',
    },
    admin: {
        id: '00000000-0000-4000-8000-000000000002',
        name: 'Demo Admin',
        role: 'admin',
    },
};

export const DemoLoginRequest = z.strictObject({ role: Role });
export type DemoLoginRequest = z.infer<typeof DemoLoginRequest>;

export const DemoLoginResponse = z.object({
    token: z.string(),
    expiresAt: z.iso.datetime(),
    user: User,
});
export type DemoLoginResponse = z.infer<typeof DemoLoginResponse>;
