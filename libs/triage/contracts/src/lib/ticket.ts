import { Customer, PageQuery, pageOf } from '@opspilot/shared/contracts';
import { z } from 'zod';
import { Category, Priority, Sentiment, Team } from './labels';
import { KeyQuote } from './quote';
import { RichDoc } from './rich-text';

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

/** Who accepted the labels: a person, or autopilot because the model was sure enough. */
export const ApprovalSource = z.enum(['agent', 'autopilot']);
export type ApprovalSource = z.infer<typeof ApprovalSource>;

/** A leading `-` means descending. */
export const TicketSort = z.enum(['-createdAt', 'createdAt', '-priority', 'priority']);
export type TicketSort = z.infer<typeof TicketSort>;

const percent = z.coerce.number().int().min(0).max(100);

export const TicketListQuery = z.strictObject({
    ...PageQuery.shape,
    status: TicketStatus.optional(),
    category: Category.optional(),
    priority: Priority.optional(),
    team: Team.optional(),
    /** Only open tickets that nobody, person or autopilot, has approved. */
    needsYou: z.literal('true').optional(),
    /** Only tickets whose current labels this source, or `any` of them, approved. */
    approvedBy: z.enum([...ApprovalSource.options, 'any']).optional(),
    /**
     * Only tickets whose AI confidence, rounded to a whole percent, lies in this
     * range. Tickets without a score never match.
     */
    confidenceMin: percent.optional(),
    confidenceMax: percent.optional(),
    /** Case-insensitive match on the subject, or a ticket key such as `OPS-12`. */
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
    /** The words the model picked from the message. */
    highlight: z.string().nullable(),
    /** Null when no model produced the labels (seeded data, manual labels). */
    confidence: z.number().min(0).max(1).nullable(),
    /** Null when no agent has corrected the labels. */
    overrides: LabelOverrides.nullable(),
    /** Null until someone, or autopilot, accepts the labels. */
    approvedBy: ApprovalSource.nullable(),
    createdAt: z.iso.datetime(),
});
export type TriageResult = z.infer<typeof TriageResult>;

export const TicketListItem = z.object({
    id: z.uuid(),
    /** Shown as `OPS-<number>`. */
    number: z.number().int().positive(),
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
        confidence: true,
        approvedBy: true,
        summary: true,
    }).nullable(),
    /** The telling sentence of the first message, for the AI Lens. */
    quote: KeyQuote.nullable(),
});
export type TicketListItem = z.infer<typeof TicketListItem>;

export const TicketListResponse = pageOf(TicketListItem);
export type TicketListResponse = z.infer<typeof TicketListResponse>;

export const TicketMessage = z.object({
    id: z.uuid(),
    author: MessageAuthor,
    /** The account that replied, where it was recorded. */
    authorName: z.string().nullish(),
    body: z.string(),
    /** Set on replies written in the editor. */
    doc: RichDoc.nullish(),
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

export const TicketDetail = TicketListItem.omit({
    customer: true,
    triage: true,
    quote: true,
}).extend({
    customer: Customer,
    messages: z.array(TicketMessage),
    triage: TriageResult.nullable(),
    latestDraft: Draft.nullable(),
    reopenedAt: z.iso.datetime().nullish(),
});
export type TicketDetail = z.infer<typeof TicketDetail>;
