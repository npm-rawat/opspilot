import { z } from 'zod';
import { Category, Priority } from './labels';

/** The longest range one request may ask for, in days. */
export const STATS_MAX_DAYS = 366;
export const STATS_DEFAULT_DAYS = 90;

/** Both ends are whole UTC days and are included. */
export const StatsQuery = z.object({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
});
export type StatsQuery = z.infer<typeof StatsQuery>;

const count = z.number().int().nonnegative();

export const OverrideField = z.enum(['category', 'priority', 'sentiment', 'team']);
export type OverrideField = z.infer<typeof OverrideField>;

/** Latency counts only the calls that succeeded; null when there were none. */
export const CallUsage = z.object({
    calls: count,
    failed: count,
    fallbacks: count,
    inputTokens: count,
    outputTokens: count,
    latencyP50Ms: count.nullable(),
    latencyP95Ms: count.nullable(),
});
export type CallUsage = z.infer<typeof CallUsage>;

export const TriageStats = z.object({
    from: z.iso.date(),
    to: z.iso.date(),
    /** Tickets that arrived in the range. */
    tickets: z.object({ total: count, unlabelled: count }),
    /** One entry per day of the range, oldest first. */
    volume: z.array(z.object({ date: z.iso.date(), created: count, resolved: count })),
    /** Current labels of the tickets that arrived in the range. */
    byCategory: z.record(Category, count),
    byPriority: z.record(Priority, count),
    /** Over the model suggestions made in the range and still in force. */
    overrides: z.object({
        suggested: count,
        /** Suggestions where an agent changed at least one label. */
        corrected: count,
        byField: z.record(OverrideField, count),
    }),
    /** Drafts reviewed in the range. */
    reviews: z.object({
        approve: count,
        edit: count,
        reject: count,
        /** How much of an edited draft was changed, 0 to 1; null without edits. */
        meanEditRatio: z.number().nullable(),
    }),
    /** Model calls made in the range. */
    llm: CallUsage.extend({
        byTask: z.array(CallUsage.extend({ task: z.string() })),
    }),
});
export type TriageStats = z.infer<typeof TriageStats>;
