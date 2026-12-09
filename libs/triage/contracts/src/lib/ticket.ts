import { Customer, PageQuery, pageOf } from '@opspilot/shared/contracts';
import { z } from 'zod';
import { Category, Priority, Sentiment, Team } from './labels';

export const Channel = z.enum(['email', 'chat', 'web']);
export type Channel = z.infer<typeof Channel>;

export const TicketStatus = z.enum(['new', 'triaged', 'resolved', 'needs_manual']);
export type TicketStatus = z.infer<typeof TicketStatus>;

export const MessageAuthor = z.enum(['customer', 'agent']);
export type MessageAuthor = z.infer<typeof MessageAuthor>;

export const DraftStatus = z.enum([
    'streaming',
    'ready',
    'failed',
    'approved',
    'edited',
    'rejected',
]);
export type DraftStatus = z.infer<typeof DraftStatus>;

export const ReviewAction = z.enum(['approve', 'edit', 'reject']);
export type ReviewAction = z.infer<typeof ReviewAction>;

/** A leading `-` means descending. */
export const TicketSort = z.enum(['-createdAt', 'createdAt', '-priority', 'priority']);
export type TicketSort = z.infer<typeof TicketSort>;

export const TicketListQuery = z.strictObject({
    ...PageQuery.shape,
    status: TicketStatus.optional(),
    category: Category.optional(),
    priority: Priority.optional(),
    team: Team.optional(),
    /** Case-insensitive match on the subject. */
    q: z.string().trim().max(100).optional(),
    sort: TicketSort.default('-createdAt'),
});
export type TicketListQuery = z.infer<typeof TicketListQuery>;

const change = <T extends z.ZodType>(label: T) =>
    z.object({ from: label, to: label }).optional();

/** What an agent changed: the suggested value and the corrected one. */
export const LabelOverrides = z.object({
    category: change(Category),
    priority: change(Priority),
    sentiment: change(Sentiment),
    team: change(Team),
});
export type LabelOverrides = z.infer<typeof LabelOverrides>;

export const TriageResult = z.object({
    id: z.uuid(),
    category: Category,
    priority: Priority,
    sentiment: Sentiment,
    team: Team,
    summary: z.string(),
    /** Null when no model produced the labels (seeded data, manual labels). */
    confidence: z.number().min(0).max(1).nullable(),
    /** Null when no agent has corrected the labels. */
    overrides: LabelOverrides.nullable(),
    createdAt: z.iso.datetime(),
});
export type TriageResult = z.infer<typeof TriageResult>;

export const TicketListItem = z.object({
    id: z.uuid(),
    subject: z.string(),
    channel: Channel,
    status: TicketStatus,
    createdAt: z.iso.datetime(),
    resolvedAt: z.iso.datetime().nullable(),
    customer: Customer.pick({ id: true, name: true, plan: true }),
    triage: TriageResult.pick({
        category: true,
        priority: true,
        sentiment: true,
        team: true,
    }).nullable(),
});
export type TicketListItem = z.infer<typeof TicketListItem>;

export const TicketListResponse = pageOf(TicketListItem);
export type TicketListResponse = z.infer<typeof TicketListResponse>;

export const TicketMessage = z.object({
    id: z.uuid(),
    author: MessageAuthor,
    body: z.string(),
    createdAt: z.iso.datetime(),
});
export type TicketMessage = z.infer<typeof TicketMessage>;

export const Draft = z.object({
    id: z.uuid(),
    body: z.string(),
    status: DraftStatus,
    createdAt: z.iso.datetime(),
});
export type Draft = z.infer<typeof Draft>;

export const TicketDetail = TicketListItem.omit({ customer: true, triage: true }).extend({
    customer: Customer,
    messages: z.array(TicketMessage),
    triage: TriageResult.nullable(),
    latestDraft: Draft.nullable(),
});
export type TicketDetail = z.infer<typeof TicketDetail>;
