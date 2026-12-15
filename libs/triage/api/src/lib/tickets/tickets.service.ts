import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ApiException } from '@opspilot/shared/api-core';
import { customers, DATABASE, type Database, users } from '@opspilot/shared/db';
import {
    quoteFor,
    ticketNumber,
    type LabelOverrides,
    type TicketDetail,
    type TicketListQuery,
    type TicketListResponse,
    type TicketSort,
    type TriageResult,
} from '@opspilot/triage/contracts';
import {
    and,
    asc,
    count,
    desc,
    eq,
    gte,
    ilike,
    inArray,
    isNotNull,
    isNull,
    lt,
    ne,
    or,
    type SQL,
    sql,
} from 'drizzle-orm';
import { drafts, ticketMessages, tickets, triageResults } from '../db/schema';

const currentTriage = and(
    eq(triageResults.ticketId, tickets.id),
    eq(triageResults.isCurrent, true),
);

/** Untriaged tickets have no priority and sort last either way. */
const ORDER: Readonly<Record<TicketSort, SQL[]>> = {
    '-createdAt': [desc(tickets.createdAt)],
    createdAt: [asc(tickets.createdAt)],
    '-priority': [
        sql`${triageResults.priority} desc nulls last`,
        desc(tickets.createdAt),
    ],
    priority: [sql`${triageResults.priority} asc nulls last`, desc(tickets.createdAt)],
};

/** Makes `%`, `_` and `\` in a search term match themselves. */
const escapeLike = (term: string) => term.replace(/[\\%_]/g, '\\$&');

/** By subject, and by ticket key when the term is one. */
function search(term: string): SQL | undefined {
    const number = ticketNumber(term);
    return or(
        ilike(tickets.subject, `%${escapeLike(term)}%`),
        number === null ? undefined : eq(tickets.number, number),
    );
}

function filters(query: TicketListQuery): SQL | undefined {
    const { status, category, priority, team, needsYou, approvedBy, q } = query;
    const { confidenceMin: min, confidenceMax: max } = query;
    return and(
        // Half a percent either side, so a score matches the whole percent shown.
        min === undefined ? undefined : gte(triageResults.confidence, (min - 0.5) / 100),
        max === undefined ? undefined : lt(triageResults.confidence, (max + 0.5) / 100),
        needsYou && ne(tickets.status, 'resolved'),
        needsYou && isNull(triageResults.approvedBy),
        approvedBy === 'any' ? isNotNull(triageResults.approvedBy) : undefined,
        approvedBy && approvedBy !== 'any'
            ? eq(triageResults.approvedBy, approvedBy)
            : undefined,
        status && eq(tickets.status, status),
        category && eq(triageResults.category, category),
        priority && eq(triageResults.priority, priority),
        team && eq(triageResults.teamId, team),
        q ? search(q) : undefined,
    );
}

export const ticketNotFound = () =>
    new ApiException(HttpStatus.NOT_FOUND, 'ticket_not_found', 'No ticket has this ID');

type TriageRow = typeof triageResults.$inferSelect;

function toTriage(row: TriageRow): TriageResult {
    return {
        id: row.id,
        category: row.category,
        priority: row.priority,
        sentiment: row.sentiment,
        team: row.teamId as TriageResult['team'],
        summary: row.summary,
        highlight: row.highlight,
        confidence: row.confidence,
        overrides: row.overrides as LabelOverrides | null,
        approvedBy: row.approvedBy,
        createdAt: row.createdAt.toISOString(),
    };
}

function toTicket(row: typeof tickets.$inferSelect) {
    return {
        id: row.id,
        number: row.number,
        subject: row.subject,
        channel: row.channel,
        status: row.status,
        createdAt: row.createdAt.toISOString(),
        resolvedAt: row.resolvedAt?.toISOString() ?? null,
    };
}

@Injectable()
export class TicketsService {
    constructor(@Inject(DATABASE) private readonly db: Database) {}

    async list(query: TicketListQuery): Promise<TicketListResponse> {
        const where = filters(query);
        const [rows, [{ total }]] = await Promise.all([
            this.db
                .select({ ticket: tickets, customer: customers, triage: triageResults })
                .from(tickets)
                .innerJoin(customers, eq(customers.id, tickets.customerId))
                .leftJoin(triageResults, currentTriage)
                .where(where)
                .orderBy(...ORDER[query.sort], asc(tickets.id))
                .limit(query.pageSize)
                .offset((query.page - 1) * query.pageSize),
            this.db
                .select({ total: count() })
                .from(tickets)
                .leftJoin(triageResults, currentTriage)
                .where(where),
        ]);

        const firstMessages = await this.firstMessages(rows.map((r) => r.ticket.id));

        return {
            items: rows.map(({ ticket, customer, triage }) => ({
                ...toTicket(ticket),
                quote: quoteFor(firstMessages.get(ticket.id) ?? '', triage?.highlight),
                customer: { id: customer.id, name: customer.name, plan: customer.plan },
                triage: triage && {
                    category: triage.category,
                    priority: triage.priority,
                    sentiment: triage.sentiment,
                    team: toTriage(triage).team,
                    confidence: triage.confidence,
                    approvedBy: triage.approvedBy,
                    summary: triage.summary,
                },
            })),
            page: query.page,
            pageSize: query.pageSize,
            total,
        };
    }

    /** The customer's first message on each of these tickets. */
    private async firstMessages(ids: string[]): Promise<Map<string, string>> {
        const first = new Map<string, string>();
        if (!ids.length) return first;
        const messages = await this.db
            .select({ ticketId: ticketMessages.ticketId, body: ticketMessages.body })
            .from(ticketMessages)
            .where(
                and(
                    inArray(ticketMessages.ticketId, ids),
                    eq(ticketMessages.author, 'customer'),
                ),
            )
            .orderBy(asc(ticketMessages.createdAt), asc(ticketMessages.id));
        for (const { ticketId, body } of messages) {
            if (!first.has(ticketId)) first.set(ticketId, body);
        }
        return first;
    }

    /** The ID behind a ticket key. */
    async idOf(number: number): Promise<string> {
        const [row] = await this.db
            .select({ id: tickets.id })
            .from(tickets)
            .where(eq(tickets.number, number));
        if (!row) throw ticketNotFound();
        return row.id;
    }

    /** Takes a resolved ticket back to open. Its labels and replies stay. */
    async reopen(id: string): Promise<TicketDetail> {
        await this.db.transaction(async (tx) => {
            const [ticket] = await tx
                .select({ status: tickets.status })
                .from(tickets)
                .where(eq(tickets.id, id))
                .for('update');
            if (!ticket) throw ticketNotFound();
            if (ticket.status !== 'resolved') {
                throw new ApiException(
                    HttpStatus.CONFLICT,
                    'ticket_not_resolved',
                    'Only a resolved ticket can be reopened',
                );
            }
            const [triage] = await tx
                .select({ id: triageResults.id })
                .from(triageResults)
                .where(
                    and(
                        eq(triageResults.ticketId, id),
                        eq(triageResults.isCurrent, true),
                    ),
                );
            await tx
                .update(tickets)
                .set({
                    status: triage ? 'triaged' : 'new',
                    resolvedAt: null,
                    reopenedAt: new Date(),
                })
                .where(eq(tickets.id, id));
        });
        return this.detail(id);
    }

    async detail(id: string): Promise<TicketDetail> {
        const [row] = await this.db
            .select({ ticket: tickets, customer: customers, triage: triageResults })
            .from(tickets)
            .innerJoin(customers, eq(customers.id, tickets.customerId))
            .leftJoin(triageResults, currentTriage)
            .where(eq(tickets.id, id));
        if (!row) throw ticketNotFound();
        const [messages, [draft]] = await Promise.all([
            this.db
                .select({ message: ticketMessages, authorName: users.name })
                .from(ticketMessages)
                .leftJoin(users, eq(users.id, ticketMessages.authorId))
                .where(eq(ticketMessages.ticketId, id))
                .orderBy(asc(ticketMessages.createdAt), asc(ticketMessages.id)),
            this.db
                .select()
                .from(drafts)
                .where(eq(drafts.ticketId, id))
                .orderBy(desc(drafts.createdAt))
                .limit(1),
        ]);

        return {
            ...toTicket(row.ticket),
            customer: row.customer,
            messages: messages.map(({ message: m, authorName }) => ({
                id: m.id,
                author: m.author,
                authorName,
                body: m.body,
                doc: m.doc as TicketDetail['messages'][number]['doc'],
                createdAt: m.createdAt.toISOString(),
            })),
            triage: row.triage && toTriage(row.triage),
            reopenedAt: row.ticket.reopenedAt?.toISOString() ?? null,
            latestDraft: draft
                ? {
                      id: draft.id,
                      body: draft.body,
                      status: draft.status,
                      createdAt: draft.createdAt.toISOString(),
                  }
                : null,
        };
    }
}
