import { z } from 'zod';

export const LlmCallStatus = z.enum([
    'ok',
    'invalid',
    'timeout',
    'rate_limited',
    'error',
]);
export type LlmCallStatus = z.infer<typeof LlmCallStatus>;

/** `limit` is null when the provider publishes none. */
const Used = z.object({ used: z.number(), limit: z.number().nullable() });

/** What is left of the free quotas, counted from this application's own calls. */
export const LlmQuota = z.object({
    /** Counting starts here: midnight UTC. */
    since: z.iso.datetime(),
    /** The application's own daily cap, across every model. */
    app: z.object({ used: z.number(), limit: z.number() }),
    models: z.array(
        z.object({
            provider: z.string(),
            model: z.string(),
            tasks: z.array(z.object({ task: z.string(), fallback: z.boolean() })),
            requests: Used,
            tokens: Used,
            /** Calls that can still be made today, or null if nothing limits them. */
            remaining: z.number().nullable(),
        }),
    ),
});
export type LlmQuota = z.infer<typeof LlmQuota>;

/** What the caller's own network may still ask of the AI. */
export const LlmAllowance = z.object({
    /** The most one batch can hold. */
    limit: z.number(),
    /** Calls that can be made right now. */
    remaining: z.number(),
    /** How long until the next call is allowed, or 0 if one is allowed now. */
    retryAfterSeconds: z.number(),
});
export type LlmAllowance = z.infer<typeof LlmAllowance>;
