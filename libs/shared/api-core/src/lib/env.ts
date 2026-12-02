import { z } from 'zod';

/**
 * Environment variables the API reads today. Later milestones add theirs here
 * (see `.env.example` for the full planned list).
 */
export const Env = z.object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(0).max(65535).default(3000),
    LOG_LEVEL: z
        .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
        .default('info'),
    WEB_ORIGIN: z.url().default('http://localhost:4200'),
});
export type Env = z.infer<typeof Env>;

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
    // An empty value (`PORT=`) means "not set", so the default applies.
    const present = Object.fromEntries(
        Object.entries(source).filter(([, value]) => value),
    );
    const parsed = Env.safeParse(present);
    if (!parsed.success) {
        throw new Error(`Invalid environment:\n${z.prettifyError(parsed.error)}`);
    }
    return parsed.data;
}
