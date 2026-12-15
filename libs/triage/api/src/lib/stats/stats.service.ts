import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ApiException } from '@opspilot/shared/api-core';
import { DATABASE, type Database, llmCalls } from '@opspilot/shared/db';
import {
    Category,
    OverrideField,
    Priority,
    STATS_DEFAULT_DAYS,
    STATS_MAX_DAYS,
    type StatsQuery,
    type TriageStats,
} from '@opspilot/triage/contracts';
import { TRIAGE_MODULE_ID } from '@opspilot/triage/contracts/module-id';
import {
    and,
    count,
    eq,
    gte,
    isNotNull,
    lt,
    type SQL,
    sql,
    type SQLWrapper,
} from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { draftReviews, tickets, triageResults } from '../db/schema';

const DAY_MS = 86_400_000;

const isoDay = (date: Date) => date.toISOString().slice(0, 10);
const startOf = (day: string) => new Date(`${day}T00:00:00Z`);
const addDays = (date: Date, days: number) => new Date(date.getTime() + days * DAY_MS);

const zeros = <T extends string>(keys: readonly T[]) =>
    Object.fromEntries(keys.map((key) => [key, 0])) as Record<T, number>;

/** The UTC day a timestamp falls on, as `YYYY-MM-DD`. */
const dayOf = (column: SQLWrapper) =>
    sql<string>`to_char(${column} at time zone 'UTC', 'YYYY-MM-DD')`;

const countWhere = (condition: SQL) =>
    sql`count(*) filter (where ${condition})`.mapWith(Number);

const total = (column: SQLWrapper) => sql`coalesce(sum(${column}), 0)`.mapWith(Number);

/** Latency of the calls that succeeded: a timeout would only measure the limit. */
const percentile = (share: number) =>
    sql<number | null>`round(percentile_cont(${sql.raw(String(share))}) within group (
        order by ${llmCalls.latencyMs}
    ) filter (where ${llmCalls.status} = 'ok'))`.mapWith(Number);

const usage = {
    calls: count(),
    failed: countWhere(sql`${llmCalls.status} <> 'ok'`),
    fallbacks: countWhere(sql`${llmCalls.isFallback}`),
    inputTokens: total(llmCalls.inputTokens),
    outputTokens: total(llmCalls.outputTokens),
    latencyP50Ms: percentile(0.5),
    latencyP95Ms: percentile(0.95),
};

@Injectable()
export class StatsService {
    constructor(@Inject(DATABASE) private readonly db: Database) {}

    async triage(query: StatsQuery): Promise<TriageStats> {
        const { from, to, days } = range(query);
        const start = startOf(from);
        const end = addDays(startOf(to), 1);
        const within = (column: AnyPgColumn) => and(gte(column, start), lt(column, end));

        const arrived = await this.db
            .select({
                category: triageResults.category,
                priority: triageResults.priority,
                total: count(),
            })
            .from(tickets)
            .leftJoin(
                triageResults,
                and(
                    eq(triageResults.ticketId, tickets.id),
                    eq(triageResults.isCurrent, true),
                ),
            )
            .where(within(tickets.createdAt))
            .groupBy(triageResults.category, triageResults.priority);

        const byCategory = zeros(Category.options);
        const byPriority = zeros(Priority.options);
        const ticketTotals = { total: 0, unlabelled: 0 };
        for (const row of arrived) {
            ticketTotals.total += row.total;
            if (!row.category || !row.priority) {
                ticketTotals.unlabelled += row.total;
                continue;
            }
            byCategory[row.category] += row.total;
            byPriority[row.priority] += row.total;
        }

        return {
            from,
            to,
            tickets: ticketTotals,
            volume: await this.volume(start, days, within),
            byCategory,
            byPriority,
            overrides: await this.overrides(within(triageResults.createdAt)),
            reviews: await this.reviews(within(draftReviews.createdAt)),
            llm: await this.llm(within(llmCalls.createdAt)),
        };
    }

    private async volume(
        start: Date,
        days: number,
        within: (column: AnyPgColumn) => SQL | undefined,
    ): Promise<TriageStats['volume']> {
        const perDay = async (column: AnyPgColumn) => {
            const rows = await this.db
                .select({ date: dayOf(column), total: count() })
                .from(tickets)
                .where(within(column))
                .groupBy(sql`1`);
            return new Map(rows.map((row) => [row.date, row.total]));
        };
        const created = await perDay(tickets.createdAt);
        const resolved = await perDay(tickets.resolvedAt);
        return Array.from({ length: days }, (_, i) => {
            const date = isoDay(addDays(start, i));
            return {
                date,
                created: created.get(date) ?? 0,
                resolved: resolved.get(date) ?? 0,
            };
        });
    }

    /** Only rows a model wrote can be overridden: seeded and hand labels cannot. */
    private async overrides(within?: SQL): Promise<TriageStats['overrides']> {
        const changed = (field: OverrideField) =>
            countWhere(sql`${triageResults.overrides} ? ${field}::text`);
        const [row] = await this.db
            .select({
                suggested: count(),
                corrected: countWhere(sql`${triageResults.overrides} is not null`),
                category: changed('category'),
                priority: changed('priority'),
                sentiment: changed('sentiment'),
                team: changed('team'),
            })
            .from(triageResults)
            .where(
                and(
                    within,
                    eq(triageResults.isCurrent, true),
                    isNotNull(triageResults.llmCallId),
                ),
            );
        const { suggested, corrected, ...byField } = row;
        return { suggested, corrected, byField };
    }

    private async reviews(within?: SQL): Promise<TriageStats['reviews']> {
        const rows = await this.db
            .select({
                action: draftReviews.action,
                total: count(),
                editRatio: sql<number | null>`avg(${draftReviews.editRatio})`,
            })
            .from(draftReviews)
            .where(within)
            .groupBy(draftReviews.action);
        const reviews = { ...zeros(['approve', 'edit', 'reject']), meanEditRatio: null };
        for (const row of rows) reviews[row.action] = row.total;
        const edited = rows.find((row) => row.action === 'edit')?.editRatio;
        return { ...reviews, meanEditRatio: edited == null ? null : Number(edited) };
    }

    private async llm(within?: SQL): Promise<TriageStats['llm']> {
        const calls = and(within, eq(llmCalls.module, TRIAGE_MODULE_ID));
        const [overall] = await this.db.select(usage).from(llmCalls).where(calls);
        const byTask = await this.db
            .select({ task: llmCalls.task, ...usage })
            .from(llmCalls)
            .where(calls)
            .groupBy(llmCalls.task)
            .orderBy(llmCalls.task);
        return { ...overall, byTask };
    }
}

/** The days asked for, or the last 90 up to today. */
function range(query: StatsQuery): { from: string; to: string; days: number } {
    const to = query.to ?? isoDay(new Date());
    const from = query.from ?? isoDay(addDays(startOf(to), 1 - STATS_DEFAULT_DAYS));
    const days = (startOf(to).getTime() - startOf(from).getTime()) / DAY_MS + 1;
    if (days < 1 || days > STATS_MAX_DAYS) {
        throw new ApiException(
            HttpStatus.BAD_REQUEST,
            'validation_failed',
            days < 1
                ? '`from` must not be after `to`'
                : `A range covers at most ${STATS_MAX_DAYS} days`,
        );
    }
    return { from, to, days };
}
