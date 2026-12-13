import { randomBytes } from 'node:crypto';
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
    /** Compared with the browser's `Origin` header, so a path or slash is dropped. */
    WEB_ORIGIN: z
        .url()
        .default('http://localhost:4200')
        .transform((url) => new URL(url).origin),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    JWT_SECRET: z.string().min(32, 'use at least 32 characters'),
    JWT_TTL_SECONDS: z.coerce.number().int().min(60).max(86_400).default(7200),
    /** Comma-separated `provider:model`, primary first. */
    LLM_CLASSIFY: z
        .string()
        .default('gemini:gemini-3.5-flash-lite,groq:openai/gpt-oss-20b'),
    LLM_DAILY_CALL_CAP: z.coerce.number().int().min(0).default(300),
    PROMPT_CLASSIFY: z.string().default('v2'),
    /** A provider without a key is skipped. */
    GEMINI_API_KEY: z.string().optional(),
    GROQ_API_KEY: z.string().optional(),
});
export type Env = z.infer<typeof Env>;

/** Matches `.env.example` and `docker-compose.yml`. */
const LOCAL_DATABASE_URL =
    'postgres://opspilot:opspilot_local_only@localhost:5432/opspilot';

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
    // An empty value (`PORT=`) means "not set", so the default applies.
    const present = Object.fromEntries(
        Object.entries(source).filter(([, value]) => value),
    );
    // Outside production the API starts without any configuration. A generated
    // secret lasts only as long as the process, so restarts sign everyone out.
    const fallbacks =
        present['NODE_ENV'] === 'production'
            ? {}
            : {
                  DATABASE_URL: LOCAL_DATABASE_URL,
                  JWT_SECRET: randomBytes(32).toString('hex'),
              };
    const parsed = Env.safeParse({ ...fallbacks, ...present });
    if (!parsed.success) {
        throw new Error(`Invalid environment:\n${z.prettifyError(parsed.error)}`);
    }
    return parsed.data;
}
