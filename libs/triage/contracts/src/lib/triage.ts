import { z } from 'zod';
import { Category, Priority, Sentiment, Team } from './labels';

/**
 * What the classification model returns. Strict, with every field required, which is
 * what providers' JSON-schema modes accept.
 */
export const TriageOutput = z.strictObject({
    reasoning: z.string(),
    category: Category,
    priority: Priority,
    sentiment: Sentiment,
    team: Team,
    summary: z.string(),
    confidence: z.number(),
});
export type TriageOutput = z.infer<typeof TriageOutput>;

/** Lengths and ranges are checked after parsing: not every provider enforces them. */
export const CheckedTriageOutput = TriageOutput.refine(
    (o) => o.confidence >= 0 && o.confidence <= 1,
    { path: ['confidence'], message: 'must be between 0 and 1' },
)
    .refine((o) => o.reasoning.length <= 600, {
        path: ['reasoning'],
        message: 'must be one or two sentences, at most 600 characters',
    })
    .refine((o) => o.summary.trim().length > 0 && o.summary.length <= 300, {
        path: ['summary'],
        message: 'must be 1 to 300 characters',
    });

/** Prompts from version 2 also quote the words that show how serious it is. */
export const HighlightedTriageOutput = TriageOutput.extend({ highlight: z.string() });
export const CheckedHighlightedTriageOutput = CheckedTriageOutput.safeExtend({
    highlight: z.string(),
});

/** An agent's correction. A ticket without triage needs all four labels. */
export const TriageCorrection = z
    .strictObject({
        category: Category.optional(),
        priority: Priority.optional(),
        sentiment: Sentiment.optional(),
        team: Team.optional(),
    })
    .refine((c) => Object.values(c).some(Boolean), {
        message: 'give at least one label',
    });
export type TriageCorrection = z.infer<typeof TriageCorrection>;
