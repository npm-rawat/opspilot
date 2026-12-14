import { Inject, Injectable } from '@nestjs/common';
import { DATABASE, type Database } from '@opspilot/shared/db';
import {
    ApprovalSource,
    Priority,
    REPLY_MINUTES,
    type RunwayTicket,
    Team,
    type TicketIds,
    type TriageOverview,
} from '@opspilot/triage/contracts';
import { and, count, desc, eq, gte, inArray, isNotNull, isNull, ne } from 'drizzle-orm';
import { tickets, triageResults } from '../db/schema';

const RUNWAY_PER_PRIORITY = 5;
const NEXT_UNLABELLED = 5;
/** `confidence` is a 4-byte float, so 0.9 is stored a hair below 0.9. */
const ROUNDING = 1e-6;

const zeros = <T extends string>(keys: readonly T[]) =>
    Object.fromEntries(keys.map((key) => [key, 0])) as Record<T, number>;

@Injectable()
export class AutopilotService {
    constructor(@Inject(DATABASE) private readonly db: Database) {}

    async overview(): Promise<TriageOverview> {
        const rows = await this.db
            .select({
                id: tickets.id,
                subject: tickets.subject,
                createdAt: tickets.createdAt,
                priority: triageResults.priority,
                team: triageResults.teamId,
                confidence: triageResults.confidence,
                approvedBy: triageResults.approvedBy,
            })
            .from(tickets)
            .leftJoin(
                triageResults,
                and(
                    eq(triageResults.ticketId, tickets.id),
                    eq(triageResults.isCurrent, true),
                ),
            )
            .where(ne(tickets.status, 'resolved'))
            .orderBy(desc(tickets.createdAt));

        const byPriority = zeros(Priority.options);
        const byTeam = zeros(Team.options);
        const runway: RunwayTicket[] = [];
        const onRunway = zeros(Priority.options);
        const late = zeros(Priority.options);
        const now = Date.now();
        const candidates: number[] = [];
        const unlabelled: string[] = [];
        let needsYou = 0;
        let autopiloted = 0;

        for (const row of rows) {
            const { priority, approvedBy, confidence } = row;
            if (!approvedBy) needsYou++;
            if (approvedBy === 'autopilot') autopiloted++;
            if (!priority) {
                unlabelled.push(row.id);
                continue;
            }
            byPriority[priority]++;
            byTeam[row.team as Team]++;
            if (approvedBy) continue;
            const waited = (now - row.createdAt.getTime()) / 60_000;
            if (waited >= REPLY_MINUTES[priority]) late[priority]++;
            // Urgent tickets always go to a person.
            if (priority !== 'urgent' && confidence !== null) candidates.push(confidence);
            if (onRunway[priority] < RUNWAY_PER_PRIORITY) {
                onRunway[priority]++;
                runway.push({
                    id: row.id,
                    subject: row.subject,
                    priority,
                    createdAt: row.createdAt.toISOString(),
                });
            }
        }

        const [resolved] = await this.db
            .select({ total: count() })
            .from(tickets)
            .where(eq(tickets.status, 'resolved'));

        const approved = zeros(ApprovalSource.options);
        const totals = await this.db
            .select({ source: triageResults.approvedBy, total: count() })
            .from(triageResults)
            .where(
                and(
                    eq(triageResults.isCurrent, true),
                    isNotNull(triageResults.approvedBy),
                ),
            )
            .groupBy(triageResults.approvedBy);
        for (const { source, total } of totals) approved[source!] = total;

        const scores = Array<number>(101).fill(0);
        const scored = await this.db
            .select({ confidence: triageResults.confidence })
            .from(triageResults)
            .where(
                and(
                    eq(triageResults.isCurrent, true),
                    isNotNull(triageResults.confidence),
                ),
            );
        for (const { confidence } of scored) scores[Math.round(confidence! * 100)]++;

        return {
            open: rows.length,
            resolved: resolved?.total ?? 0,
            approved,
            scores,
            needsYou,
            autopiloted,
            unlabelled: unlabelled.length,
            nextUnlabelled: unlabelled.slice(0, NEXT_UNLABELLED),
            byPriority,
            byTeam,
            candidates,
            runway,
            late,
        };
    }

    /** Approves every open, non-urgent ticket the model was sure enough about. */
    async engage(minConfidence: number): Promise<TicketIds> {
        const open = this.db
            .select({ id: tickets.id })
            .from(tickets)
            .where(ne(tickets.status, 'resolved'));
        const approved = await this.db
            .update(triageResults)
            .set({ approvedBy: 'autopilot', approvedAt: new Date() })
            .where(
                and(
                    eq(triageResults.isCurrent, true),
                    isNull(triageResults.approvedBy),
                    ne(triageResults.priority, 'urgent'),
                    gte(triageResults.confidence, minConfidence - ROUNDING),
                    inArray(triageResults.ticketId, open),
                ),
            )
            .returning({ ticketId: triageResults.ticketId });
        return { ticketIds: approved.map((row) => row.ticketId) };
    }

    async undo(ticketIds: string[]): Promise<TicketIds> {
        const undone = await this.db
            .update(triageResults)
            .set({ approvedBy: null, approvedAt: null })
            .where(
                and(
                    eq(triageResults.isCurrent, true),
                    inArray(triageResults.ticketId, ticketIds),
                ),
            )
            .returning({ ticketId: triageResults.ticketId });
        return { ticketIds: undone.map((row) => row.ticketId) };
    }
}
