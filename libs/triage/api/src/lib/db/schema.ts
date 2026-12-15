/** Tables owned by the triage module. */
import {
    customers,
    enumValues,
    llmCalls,
    teams,
    users,
} from '@opspilot/shared/db/schema';
import {
    ApprovalSource,
    Category,
    Channel,
    DraftStatus,
    MessageAuthor,
    Priority,
    ReviewAction,
    Sentiment,
    TicketStatus,
} from '@opspilot/triage/contracts';
import { sql } from 'drizzle-orm';
import {
    boolean,
    customType,
    index,
    integer,
    jsonb,
    pgEnum,
    pgTable,
    real,
    text,
    timestamp,
    uniqueIndex,
    uuid,
    varchar,
} from 'drizzle-orm/pg-core';

export const ticketChannel = pgEnum('ticket_channel', enumValues(Channel.options));
export const ticketStatus = pgEnum('ticket_status', enumValues(TicketStatus.options));
export const messageAuthor = pgEnum('message_author', enumValues(MessageAuthor.options));
export const ticketCategory = pgEnum('ticket_category', enumValues(Category.options));
/** Enum order is the sort order: low to urgent. */
export const ticketPriority = pgEnum('ticket_priority', enumValues(Priority.options));
export const ticketSentiment = pgEnum('ticket_sentiment', enumValues(Sentiment.options));
export const approvalSource = pgEnum(
    'approval_source',
    enumValues(ApprovalSource.options),
);
export const draftStatus = pgEnum('draft_status', enumValues(DraftStatus.options));
export const reviewAction = pgEnum('review_action', enumValues(ReviewAction.options));

const createdAt = () =>
    timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

export const tickets = pgTable(
    'tickets',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        /** The short ID, `OPS-<number>`. */
        number: integer('number').notNull().unique().generatedAlwaysAsIdentity(),
        customerId: uuid('customer_id')
            .notNull()
            .references(() => customers.id, { onDelete: 'cascade' }),
        subject: varchar('subject', { length: 150 }).notNull(),
        channel: ticketChannel('channel').notNull(),
        status: ticketStatus('status').notNull().default('new'),
        createdAt: createdAt(),
        resolvedAt: timestamp('resolved_at', { withTimezone: true }),
        /** When an admin last took a resolved ticket back. */
        reopenedAt: timestamp('reopened_at', { withTimezone: true }),
    },
    (table) => [
        index('tickets_created_at_idx').on(table.createdAt),
        index('tickets_status_idx').on(table.status),
        index('tickets_customer_id_idx').on(table.customerId),
    ],
);

const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' });

export const ticketMessages = pgTable(
    'ticket_messages',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        ticketId: uuid('ticket_id')
            .notNull()
            .references(() => tickets.id, { onDelete: 'cascade' }),
        author: messageAuthor('author').notNull(),
        /** Which account replied; null on customers' and earlier messages. */
        authorId: uuid('author_id').references(() => users.id, { onDelete: 'set null' }),
        body: text('body').notNull(),
        /** The formatted reply, as editor JSON. `body` holds its words. */
        doc: jsonb('doc'),
        createdAt: createdAt(),
    },
    (table) => [index('ticket_messages_ticket_id_idx').on(table.ticketId)],
);

export const triageResults = pgTable(
    'triage_results',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        ticketId: uuid('ticket_id')
            .notNull()
            .references(() => tickets.id, { onDelete: 'cascade' }),
        /** Null when no model produced the row (seeded data, manual labels). */
        llmCallId: uuid('llm_call_id').references(() => llmCalls.id, {
            onDelete: 'set null',
        }),
        category: ticketCategory('category').notNull(),
        priority: ticketPriority('priority').notNull(),
        sentiment: ticketSentiment('sentiment').notNull(),
        teamId: varchar('team_id', { length: 40 })
            .notNull()
            .references(() => teams.id),
        summary: text('summary').notNull(),
        confidence: real('confidence'),
        /** The customer's words the model picked as the telling ones. */
        highlight: text('highlight'),
        isCurrent: boolean('is_current').notNull().default(true),
        /** Agent corrections to the suggested labels. */
        overrides: jsonb('overrides'),
        approvedBy: approvalSource('approved_by'),
        approvedAt: timestamp('approved_at', { withTimezone: true }),
        createdAt: createdAt(),
    },
    (table) => [
        index('triage_results_ticket_id_idx').on(table.ticketId),
        uniqueIndex('triage_results_one_current_idx')
            .on(table.ticketId)
            .where(sql`${table.isCurrent}`),
    ],
);

export const drafts = pgTable(
    'drafts',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        ticketId: uuid('ticket_id')
            .notNull()
            .references(() => tickets.id, { onDelete: 'cascade' }),
        llmCallId: uuid('llm_call_id').references(() => llmCalls.id, {
            onDelete: 'set null',
        }),
        body: text('body').notNull().default(''),
        status: draftStatus('status').notNull(),
        createdAt: createdAt(),
    },
    (table) => [index('drafts_ticket_id_idx').on(table.ticketId)],
);

export const draftReviews = pgTable('draft_reviews', {
    id: uuid('id').primaryKey().defaultRandom(),
    draftId: uuid('draft_id')
        .notNull()
        .unique()
        .references(() => drafts.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
        .notNull()
        .references(() => users.id),
    action: reviewAction('action').notNull(),
    finalBody: text('final_body'),
    editRatio: real('edit_ratio'),
    rejectReason: text('reject_reason'),
    createdAt: createdAt(),
});

/** Images and videos of replies. Small files only, so no file store is needed. */
export const ticketAttachments = pgTable(
    'ticket_attachments',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        ticketId: uuid('ticket_id')
            .notNull()
            .references(() => tickets.id, { onDelete: 'cascade' }),
        name: varchar('name', { length: 120 }).notNull(),
        mime: varchar('mime', { length: 40 }).notNull(),
        size: integer('size').notNull(),
        data: bytea('data').notNull(),
        createdAt: createdAt(),
    },
    (table) => [index('ticket_attachments_ticket_id_idx').on(table.ticketId)],
);
