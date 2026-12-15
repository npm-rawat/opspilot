import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ApiException, ENV, type Env } from '@opspilot/shared/api-core';
import type { User } from '@opspilot/shared/contracts';
import { customers, DATABASE, type Database } from '@opspilot/shared/db';
import {
    LLM_ROUTER,
    type LlmRouter,
    LlmStreamError,
    LlmUnavailableError,
    type UnavailableReason,
} from '@opspilot/shared/llm';
import {
    attachmentIds,
    docText,
    type DraftEvent,
    type RefineResponse,
    type ReplyRequest,
    type ReviewRequest,
    type Team,
    type TicketDetail,
    TRIAGE_MODULE_ID,
} from '@opspilot/triage/contracts';
import { and, asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
    draftReviews,
    drafts,
    ticketMessages,
    tickets,
    triageResults,
} from '../db/schema';
import { keepOnly } from './attachments.service';
import { type DraftInput, type DraftPrompt, draftPrompt } from '../prompts';
import { refineV1 } from '../prompts/refine/v1';
import { TicketsService, ticketNotFound } from '../tickets/tickets.service';
import { editRatio } from './edit-ratio';

const FIRST_TOKEN_TIMEOUT_MS = 10_000;
const TOTAL_TIMEOUT_MS = 60_000;

const UNAVAILABLE: Readonly<Record<UnavailableReason, [string, boolean]>> = {
    not_configured: ['llm_not_configured', false],
    daily_cap: ['llm_daily_cap', false],
    all_failed: ['llm_unavailable', true],
};

const conflict = (code: string, message: string) =>
    new ApiException(HttpStatus.CONFLICT, code, message);

const resolved = () =>
    conflict('ticket_resolved', 'This ticket is resolved and needs no new reply');

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

/** "Sends" in name only: the reply joins the thread and the ticket is resolved. */
async function sendReply(
    tx: Tx,
    ticketId: string,
    authorId: string,
    body: string,
    doc: ReplyRequest['doc'] | null,
): Promise<void> {
    await tx
        .insert(ticketMessages)
        .values({ ticketId, author: 'agent', authorId, body, doc });
    await tx
        .update(tickets)
        .set({ status: 'resolved', resolvedAt: new Date() })
        .where(eq(tickets.id, ticketId));
}

@Injectable()
export class DraftsService {
    private readonly logger = new Logger(DraftsService.name);
    private readonly prompt: DraftPrompt;

    constructor(
        @Inject(DATABASE) private readonly db: Database,
        @Inject(LLM_ROUTER) private readonly router: LlmRouter,
        @Inject(ENV) env: Env,
        private readonly tickets: TicketsService,
    ) {
        this.prompt = draftPrompt(env.PROMPT_DRAFT);
    }

    /** Everything the model is told. Fails before any event is sent. */
    async input(ticketId: string): Promise<DraftInput> {
        const [row] = await this.db
            .select({ ticket: tickets, customer: customers, triage: triageResults })
            .from(tickets)
            .innerJoin(customers, eq(customers.id, tickets.customerId))
            .leftJoin(
                triageResults,
                and(
                    eq(triageResults.ticketId, tickets.id),
                    eq(triageResults.isCurrent, true),
                ),
            )
            .where(eq(tickets.id, ticketId));
        if (!row) throw ticketNotFound();
        const { ticket, customer, triage } = row;
        if (ticket.status === 'resolved') throw resolved();
        const messages = await this.db
            .select({ author: ticketMessages.author, body: ticketMessages.body })
            .from(ticketMessages)
            .where(eq(ticketMessages.ticketId, ticketId))
            .orderBy(asc(ticketMessages.createdAt), asc(ticketMessages.id));
        return {
            subject: ticket.subject,
            channel: ticket.channel,
            plan: customer.plan,
            customerName: customer.name,
            labels: triage && {
                category: triage.category,
                priority: triage.priority,
                sentiment: triage.sentiment,
                team: triage.teamId as Team,
            },
            messages,
        };
    }

    /**
     * Writes a new draft and reports it as it goes. A row appears with the first
     * text, and ends as `ready`, or `failed` with whatever had arrived.
     */
    async *stream(
        ticketId: string,
        input: DraftInput,
        requestId: string,
        signal: AbortSignal,
    ): AsyncGenerator<DraftEvent, void> {
        let draftId: string | undefined;
        let body = '';
        let saved = false;
        const save = async (status: 'ready' | 'failed', llmCallId?: string) => {
            if (!draftId) return;
            saved = true;
            await this.db
                .update(drafts)
                .set({ body, status, llmCallId })
                .where(eq(drafts.id, draftId));
        };

        try {
            const events = this.router.streamText(
                {
                    task: 'draft',
                    module: TRIAGE_MODULE_ID,
                    requestId,
                    promptVersion: this.prompt.version,
                    request: {
                        ...this.prompt.params,
                        system: this.prompt.system,
                        user: this.prompt.buildUser(input),
                    },
                    firstTokenTimeoutMs: FIRST_TOKEN_TIMEOUT_MS,
                    timeoutMs: TOTAL_TIMEOUT_MS,
                },
                signal,
            );
            for await (const event of events) {
                if (event.type === 'start') {
                    const [row] = await this.db
                        .insert(drafts)
                        .values({ ticketId, status: 'streaming' })
                        .returning({ id: drafts.id });
                    draftId = row.id;
                    yield { type: 'start', draftId, model: event.model };
                } else if (event.type === 'token') {
                    body += event.text;
                    yield event;
                } else {
                    await save('ready', event.callId);
                    yield {
                        type: 'done',
                        latencyMs: event.latencyMs,
                        inputTokens: event.usage.inputTokens,
                        outputTokens: event.usage.outputTokens,
                    };
                }
            }
        } catch (error) {
            if (error instanceof LlmStreamError) {
                await save('failed', error.callId);
                // Nobody is listening to a cancelled stream.
                if (error.reason === 'interrupted') {
                    yield { type: 'error', code: 'draft_interrupted', retryable: true };
                }
            } else if (error instanceof LlmUnavailableError) {
                const [code, retryable] = UNAVAILABLE[error.reason];
                yield { type: 'error', code, retryable };
            } else {
                // The headers are sent, so the exception filter cannot answer.
                this.logger.error(error);
                yield { type: 'error', code: 'internal_error', retryable: true };
            }
        } finally {
            if (!saved) await save('failed');
        }
    }

    /** Fixes spelling and grammar; the pieces come back in the same order. */
    async refine(
        ticketId: string,
        texts: string[],
        requestId: string,
    ): Promise<RefineResponse> {
        const [ticket] = await this.db
            .select({ status: tickets.status })
            .from(tickets)
            .where(eq(tickets.id, ticketId));
        if (!ticket) throw ticketNotFound();
        if (ticket.status === 'resolved') throw resolved();
        try {
            const { data } = await this.router.generateJson({
                task: 'draft',
                module: TRIAGE_MODULE_ID,
                requestId,
                promptVersion: refineV1.version,
                request: {
                    ...refineV1.params,
                    system: refineV1.system,
                    user: JSON.stringify({ texts }),
                },
                jsonSchema: refineV1.jsonSchema,
                schema: z.object({ texts: z.array(z.string()).length(texts.length) }),
            });
            return data;
        } catch (error) {
            if (!(error instanceof LlmUnavailableError)) throw error;
            const [code] = UNAVAILABLE[error.reason];
            throw new ApiException(
                HttpStatus.SERVICE_UNAVAILABLE,
                code,
                'The AI could not refine the reply just now. Try again shortly.',
            );
        }
    }

    /** A reply written by the agent, with no draft behind it. */
    async reply(
        ticketId: string,
        user: User,
        reply: ReplyRequest,
    ): Promise<TicketDetail> {
        await this.db.transaction(async (tx) => {
            const [ticket] = await tx
                .select({ status: tickets.status })
                .from(tickets)
                .where(eq(tickets.id, ticketId))
                .for('update');
            if (!ticket) throw ticketNotFound();
            if (ticket.status === 'resolved') throw resolved();
            const doc = reply.doc ?? null;
            await keepOnly(tx, ticketId, doc ? attachmentIds(doc) : []);
            const body = (doc && docText(doc)) || reply.body;
            await sendReply(tx, ticketId, user.id, body, doc);
        });
        return this.tickets.detail(ticketId);
    }

    /**
     * Records the agent's decision. Approving or editing sends the reply in name
     * only: it joins the conversation and resolves the ticket.
     */
    async review(
        draftId: string,
        user: User,
        review: ReviewRequest,
    ): Promise<TicketDetail> {
        const ticketId = await this.db.transaction(async (tx) => {
            const [found] = await tx
                .select({ ticketId: drafts.ticketId })
                .from(drafts)
                .where(eq(drafts.id, draftId));
            if (!found) {
                throw new ApiException(
                    HttpStatus.NOT_FOUND,
                    'draft_not_found',
                    'No draft has this ID',
                );
            }
            const { ticketId } = found;
            // Serialises reviews of one ticket.
            const [ticket] = await tx
                .select({ status: tickets.status })
                .from(tickets)
                .where(eq(tickets.id, ticketId))
                .for('update');
            if (ticket.status === 'resolved') throw resolved();
            const [latest] = await tx
                .select()
                .from(drafts)
                .where(eq(drafts.ticketId, ticketId))
                .orderBy(desc(drafts.createdAt), desc(drafts.id))
                .limit(1);
            if (latest.id !== draftId) {
                throw conflict('draft_superseded', 'There is a newer draft');
            }
            // Half a reply can be fixed or rejected, but not approved as it is.
            const open =
                latest.status === 'ready' ||
                (latest.status === 'failed' && review.action !== 'approve');
            if (!open) {
                throw conflict(
                    'draft_not_reviewable',
                    'This draft cannot be reviewed like that',
                );
            }

            const doc = review.action === 'edit' ? (review.finalDoc ?? null) : null;
            const finalBody =
                review.action === 'approve'
                    ? latest.body
                    : review.action === 'edit'
                      ? (doc && docText(doc)) || review.finalBody
                      : null;
            await tx.insert(draftReviews).values({
                draftId,
                userId: user.id,
                action: review.action,
                finalBody,
                editRatio: finalBody === null ? null : editRatio(latest.body, finalBody),
                rejectReason: review.action === 'reject' ? review.reason : null,
            });
            const status = (
                { approve: 'approved', edit: 'edited', reject: 'rejected' } as const
            )[review.action];
            await tx.update(drafts).set({ status }).where(eq(drafts.id, draftId));
            // Uploads the reply does not show are not kept.
            await keepOnly(tx, ticketId, doc ? attachmentIds(doc) : []);
            if (finalBody !== null) {
                await sendReply(tx, ticketId, user.id, finalBody, doc);
            }
            return ticketId;
        });
        return this.tickets.detail(ticketId);
    }
}
