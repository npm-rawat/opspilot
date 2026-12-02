import { z } from 'zod';

/** The one error shape every endpoint returns. */
export const ApiError = z.object({
    code: z.string(),
    message: z.string(),
    requestId: z.string(),
    details: z.unknown().optional(),
});
export type ApiError = z.infer<typeof ApiError>;

/** `details` of a `validation_failed` error. `path` is dotted, empty for the root. */
export const ValidationIssue = z.object({ path: z.string(), message: z.string() });
export type ValidationIssue = z.infer<typeof ValidationIssue>;
