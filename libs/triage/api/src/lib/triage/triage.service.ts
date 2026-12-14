import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ApiException, ENV, type Env } from '@opspilot/shared/api-core';
import { customers, DATABASE, type Database } from '@opspilot/shared/db';
import {
    LLM_ROUTER,
    type LlmRouter,
    LlmUnavailableError,
    type UnavailableReason,
} from '@opspilot/shared/llm';
import {
    CheckedHighlightedTriageOutput,
    CheckedTriageOutput,
    HighlightedTriageOutput,
    type LabelOverrides,
    type TicketDetail,
    TRIAGE_MODULE_ID,
    type TriageCorrection,
    TriageOutput,
} from '@opspilot/triage/contracts';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { ticketMessages, tickets, triageResults } from '../db/schema';
import { type ClassifyPrompt, classifyPrompt } from '../prompts';
import { TicketsService, ticketNotFound } from '../tickets/tickets.service';

/** What to ask the model for, and how to check its answer. */
function outputOf({ highlights }: ClassifyPrompt) {
    const jsonSchema: Record<string, unknown> = {
        ...z.toJSONSchema(highlights ? HighlightedTriageOutput : TriageOutput),
    };
    delete jsonSchema['$schema'];
    const schema: z.ZodType<TriageOutput & { highlight?: string }> = highlights
        ? CheckedHighlightedTriageOutput
        : CheckedTriageOutput;
    return { jsonSchema, schema };
}

const FAILURES: Readonly<Record<UnavailableReason, [HttpStatus, string, string]>> = {
    not_configured: [
        HttpStatus.SERVICE_UNAVAILABLE,
        'llm_not_configured',
        'No AI provider is configured. Label the ticket by hand.',
    ],
    daily_cap: [
        HttpStatus.TOO_MANY_REQUESTS,
        'llm_daily_cap',
        'The daily AI limit is used up. Label the ticket by hand or try tomorrow.',
    ],
    all_failed: [
        HttpStatus.SERVICE_UNAVAILABLE,
        'llm_unavailable',
        'The AI could not classify this ticket. Label it by hand or try again.',
    ],
};

const LABELS = ['category', 'priority', 'sentiment', 'team'] as const;

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

@Injectable()
export class TriageService {
    private readonly prompt: ClassifyPrompt;

    constructor(
        @Inject(DATABASE) private readonly db: Database,
        @Inject(LLM_ROUTER) private readonly router: LlmRouter,
        @Inject(ENV) env: Env,
        private readonly tickets: TicketsService,
    ) {
        this.prompt = classifyPrompt(env.PROMPT_CLASSIFY);
    }

    /** Asks the model for labels and makes them the ticket's current triage. */
    async classify(ticketId: string, requestId: string): Promise<TicketDetail> {
        const input = await this.input(ticketId);
        const { data, callId } = await this.router
            .generateJson({
                task: 'classify',
                module: TRIAGE_MODULE_ID,
                requestId,
                promptVersion: this.prompt.version,
                request: {
                    ...this.prompt.params,
                    system: this.prompt.system,
                    user: this.prompt.buildUser(input),
                },
                ...outputOf(this.prompt),
            })
            .catch((error: unknown) => this.fail(ticketId, error));

        await this.db.transaction(async (tx) => {
            const status = await this.lock(tx, ticketId);
            await tx
                .update(triageResults)
                .set({ isCurrent: false })
                .where(eq(triageResults.ticketId, ticketId));
            await tx.insert(triageResults).values({
                ticketId,
                llmCallId: callId,
                category: data.category,
                priority: data.priority,
                sentiment: data.sentiment,
                teamId: data.team,
                summary: data.summary.trim(),
                confidence: data.confidence,
                highlight: data.highlight?.trim() || null,
            });
            await this.markTriaged(tx, ticketId, status);
        });
        return this.tickets.detail(ticketId);
    }

    /**
     * Applies an agent's labels. The columns always hold the labels in force;
     * `overrides` keeps what was suggested, as the feedback signal.
     */
    async correct(ticketId: string, correction: TriageCorrection): Promise<TicketDetail> {
        await this.db.transaction(async (tx) => {
            const status = await this.lock(tx, ticketId);
            const [current] = await tx
                .select()
                .from(triageResults)
                .where(
                    and(
                        eq(triageResults.ticketId, ticketId),
                        eq(triageResults.isCurrent, true),
                    ),
                );
            if (current) {
                const before = {
                    category: current.category,
                    priority: current.priority,
                    sentiment: current.sentiment,
                    team: current.teamId,
                };
                const overrides: Record<string, { from: string; to: string }> = {
                    ...(current.overrides as LabelOverrides | null),
                };
                for (const label of LABELS) {
                    const to = correction[label];
                    if (!to) continue;
                    const from = overrides[label]?.from ?? before[label];
                    if (to === from) delete overrides[label];
                    else overrides[label] = { from, to };
                }
                await tx
                    .update(triageResults)
                    .set({
                        category: correction.category,
                        priority: correction.priority,
                        sentiment: correction.sentiment,
                        teamId: correction.team,
                        overrides: Object.keys(overrides).length ? overrides : null,
                        // Changed labels have to be approved again.
                        approvedBy: null,
                        approvedAt: null,
                    })
                    .where(eq(triageResults.id, current.id));
            } else {
                await this.labelByHand(tx, ticketId, correction);
            }
            await this.markTriaged(tx, ticketId, status);
        });
        return this.tickets.detail(ticketId);
    }

    /** An agent accepts the current labels. */
    async approve(ticketId: string): Promise<TicketDetail> {
        await this.db.transaction(async (tx) => {
            await this.lock(tx, ticketId);
            const updated = await tx
                .update(triageResults)
                .set({ approvedBy: 'agent', approvedAt: new Date() })
                .where(
                    and(
                        eq(triageResults.ticketId, ticketId),
                        eq(triageResults.isCurrent, true),
                    ),
                )
                .returning({ id: triageResults.id });
            if (!updated.length) {
                throw new ApiException(
                    HttpStatus.CONFLICT,
                    'not_triaged',
                    'Label the ticket before approving it',
                );
            }
        });
        return this.tickets.detail(ticketId);
    }

    /**
     * Takes a ticket back to how it arrived: no labels, approval or team. Earlier
     * rows stay as history, so only the current one is retired.
     */
    async reset(ticketId: string): Promise<TicketDetail> {
        await this.db.transaction(async (tx) => {
            if ((await this.lock(tx, ticketId)) === 'resolved') {
                throw new ApiException(
                    HttpStatus.CONFLICT,
                    'ticket_resolved',
                    'A resolved ticket cannot be reset',
                );
            }
            await tx
                .update(triageResults)
                .set({ isCurrent: false })
                .where(eq(triageResults.ticketId, ticketId));
            await tx
                .update(tickets)
                .set({ status: 'new' })
                .where(eq(tickets.id, ticketId));
        });
        return this.tickets.detail(ticketId);
    }

    private async labelByHand(
        tx: Transaction,
        ticketId: string,
        { category, priority, sentiment, team }: TriageCorrection,
    ): Promise<void> {
        if (!category || !priority || !sentiment || !team) {
            const given = { category, priority, sentiment, team };
            throw new ApiException(
                HttpStatus.BAD_REQUEST,
                'validation_failed',
                'This ticket has no triage yet, so all four labels are needed',
                LABELS.filter((label) => !given[label]).map((path) => ({
                    path,
                    message: 'is required',
                })),
            );
        }
        const [ticket] = await tx
            .select({ subject: tickets.subject })
            .from(tickets)
            .where(eq(tickets.id, ticketId));
        await tx.insert(triageResults).values({
            ticketId,
            category,
            priority,
            sentiment,
            teamId: team,
            summary: ticket.subject,
        });
    }

    private async input(ticketId: string) {
        const [row] = await this.db
            .select({ ticket: tickets, plan: customers.plan })
            .from(tickets)
            .innerJoin(customers, eq(customers.id, tickets.customerId))
            .where(eq(tickets.id, ticketId));
        if (!row) throw ticketNotFound();
        const messages = await this.db
            .select({ body: ticketMessages.body })
            .from(ticketMessages)
            .where(
                and(
                    eq(ticketMessages.ticketId, ticketId),
                    eq(ticketMessages.author, 'customer'),
                ),
            )
            .orderBy(asc(ticketMessages.createdAt), asc(ticketMessages.id));
        return {
            subject: row.ticket.subject,
            channel: row.ticket.channel,
            plan: row.plan,
            body: messages.map((m) => m.body).join('\n\n'),
        };
    }

    /** When every provider fails, a new ticket is flagged; no labels are guessed. */
    private async fail(ticketId: string, error: unknown): Promise<never> {
        if (!(error instanceof LlmUnavailableError)) throw error;
        if (error.reason === 'all_failed') {
            await this.db
                .update(tickets)
                .set({ status: 'needs_manual' })
                .where(and(eq(tickets.id, ticketId), eq(tickets.status, 'new')));
        }
        throw new ApiException(...FAILURES[error.reason]);
    }

    /** Serialises writes to one ticket, so only one triage row stays current. */
    private async lock(tx: Transaction, ticketId: string) {
        const [ticket] = await tx
            .select({ status: tickets.status })
            .from(tickets)
            .where(eq(tickets.id, ticketId))
            .for('update');
        if (!ticket) throw ticketNotFound();
        return ticket.status;
    }

    private async markTriaged(
        tx: Transaction,
        ticketId: string,
        status: typeof tickets.$inferSelect.status,
    ): Promise<void> {
        if (status === 'resolved') return;
        await tx
            .update(tickets)
            .set({ status: 'triaged' })
            .where(eq(tickets.id, ticketId));
    }
}
