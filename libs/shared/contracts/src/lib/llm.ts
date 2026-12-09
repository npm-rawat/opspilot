import { z } from 'zod';

export const LlmCallStatus = z.enum([
    'ok',
    'invalid',
    'timeout',
    'rate_limited',
    'error',
]);
export type LlmCallStatus = z.infer<typeof LlmCallStatus>;
