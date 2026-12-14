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
    LLM_DRAFT: z
        .string()
        .default('groq:openai/gpt-oss-120b,gemini:gemini-3.5-flash-lite'),
    LLM_DAILY_CALL_CAP: z.coerce.number().int().min(0).default(300),
    /** AI requests one IP may make, over all routes that call an LLM. */
    LLM_IP_CALLS_PER_MINUTE: z.coerce.number().int().min(0).default(10),
    LLM_IP_CALLS_PER_DAY: z.coerce.number().int().min(0).default(30),
    /**
     * Header the host's edge sets with the visitor's IP, such as
     * `cf-connecting-ip`. Set it only behind a proxy that overwrites it.
     */
    CLIENT_IP_HEADER: z.string().toLowerCase().optional(),
    PROMPT_CLASSIFY: z.string().default('v2'),
    PROMPT_DRAFT: z.string().default('v1'),
    /** Free-tier limits shown in Settings: `provider:model=requests/tokens` a day. */
    LLM_LIMITS: z
        .string()
        .default(
            'groq:openai/gpt-oss-120b=100/200000,groq:openai/gpt-oss-20b=100/200000,gemini:gemini-3.5-flash-lite=500/',
        ),
    /** Upload space for reply images and videos, in the database. */
    ATTACHMENTS_MAX_TOTAL_MB: z.coerce.number().int().min(0).default(100),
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
