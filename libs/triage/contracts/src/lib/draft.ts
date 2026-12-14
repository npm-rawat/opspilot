import { z } from 'zod';
import { RichDoc } from './rich-text';

/** The longest reply an agent can save. */
export const MAX_REPLY_CHARS = 4000;
export const MAX_REJECT_REASON_CHARS = 500;

/** One server-sent event of `POST /tickets/:id/drafts/stream`. */
export const DraftEvent = z.discriminatedUnion('type', [
    z.object({ type: z.literal('start'), draftId: z.uuid(), model: z.string() }),
    z.object({ type: z.literal('token'), text: z.string() }),
    z.object({
        type: z.literal('done'),
        latencyMs: z.number(),
        inputTokens: z.number(),
        outputTokens: z.number(),
    }),
    z.object({ type: z.literal('error'), code: z.string(), retryable: z.boolean() }),
]);
export type DraftEvent = z.infer<typeof DraftEvent>;

/** A reply the agent wrote without a draft. */
export const ReplyRequest = z.object({
    body: z.string().trim().min(1).max(MAX_REPLY_CHARS),
    /** The formatted reply. When given, the text is taken from it. */
    doc: RichDoc.optional(),
});
export type ReplyRequest = z.infer<typeof ReplyRequest>;

/** The pieces of text of a reply, to have spelling and grammar fixed. */
export const RefineRequest = z.object({
    texts: z
        .array(z.string().max(MAX_REPLY_CHARS))
        .min(1)
        .max(200)
        .refine((texts) => texts.join('').length <= MAX_REPLY_CHARS, 'Too long'),
});
export type RefineRequest = z.infer<typeof RefineRequest>;

/** The same pieces, corrected, in the same order. */
export const RefineResponse = z.object({ texts: z.array(z.string()) });
export type RefineResponse = z.infer<typeof RefineResponse>;

export const ReviewRequest = z.discriminatedUnion('action', [
    z.object({ action: z.literal('approve') }),
    z.object({
        action: z.literal('edit'),
        finalBody: z.string().trim().min(1).max(MAX_REPLY_CHARS),
        /** The formatted reply. When given, the text is taken from it. */
        finalDoc: RichDoc.optional(),
    }),
    z.object({
        action: z.literal('reject'),
        reason: z.string().trim().min(1).max(MAX_REJECT_REASON_CHARS),
    }),
]);
export type ReviewRequest = z.infer<typeof ReviewRequest>;
