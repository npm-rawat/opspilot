import { DEMO_USERS } from '@opspilot/shared/contracts';
import { customers, type Database, teams, users } from '@opspilot/shared/db';
import { DemoDataset, Team, TEAM_NAMES } from '@opspilot/triage/contracts';
import { sql } from 'drizzle-orm';
import { draftReviews, drafts, ticketMessages, tickets, triageResults } from './schema';

const CHUNK = 200;

function chunks<T>(rows: T[]): T[][] {
    return Array.from({ length: Math.ceil(rows.length / CHUNK) }, (_, i) =>
        rows.slice(i * CHUNK, (i + 1) * CHUNK),
    );
}

export interface SeedSummary {
    customers: number;
    tickets: number;
    triageResults: number;
}

export async function hasDemoData(db: Database): Promise<boolean> {
    const rows = await db.select({ id: tickets.id }).from(tickets).limit(1);
    return rows.length > 0;
}

/**
 * Replaces all demo data with the fixture. Safe to repeat. Ages in the fixture are
 * turned into dates relative to `now`. The LLM call log is left alone.
 */
export async function seedDemoData(
    db: Database,
    fixture: unknown,
    now = new Date(),
): Promise<SeedSummary> {
    const data = DemoDataset.parse(fixture);
    const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000);

    // Oldest first, so ticket numbers follow age.
    const oldestFirst = [...data.tickets].sort(
        (a, b) => b.createdMinutesAgo - a.createdMinutesAgo,
    );
    const ticketRows = oldestFirst.map((t) => ({
        id: t.id,
        customerId: t.customerId,
        subject: t.subject,
        channel: t.channel,
        status: t.status,
        createdAt: ago(t.createdMinutesAgo),
        resolvedAt: t.resolvedMinutesAgo === null ? null : ago(t.resolvedMinutesAgo),
    }));
    const messageRows = data.tickets.map((t) => ({
        ticketId: t.id,
        author: 'customer' as const,
        body: t.body,
        createdAt: ago(t.createdMinutesAgo),
    }));
    // Untriaged tickets stay without labels. Seeded labels are the generator's, not a
    // model's prediction, so they carry no LLM call and no confidence.
    const triageRows = data.tickets
        .filter((t) => t.status === 'triaged' || t.status === 'resolved')
        .map((t) => ({
            ticketId: t.id,
            category: t.labels.category,
            priority: t.labels.priority,
            sentiment: t.labels.sentiment,
            teamId: t.labels.team,
            summary: t.summary,
            createdAt: ago(t.createdMinutesAgo),
        }));

    await db.transaction(async (tx) => {
        for (const table of [
            draftReviews,
            drafts,
            triageResults,
            ticketMessages,
            tickets,
            customers,
        ]) {
            await tx.delete(table);
        }
        await tx.execute(sql`alter table tickets alter column number restart with 1`);
        await tx
            .insert(users)
            .values(Object.values(DEMO_USERS))
            .onConflictDoUpdate({
                target: users.id,
                set: { name: sql`excluded.name`, role: sql`excluded.role` },
            });
        await tx
            .insert(teams)
            .values(Team.options.map((id) => ({ id, name: TEAM_NAMES[id] })))
            .onConflictDoUpdate({ target: teams.id, set: { name: sql`excluded.name` } });
        for (const rows of chunks(data.customers)) {
            await tx.insert(customers).values(rows);
        }
        for (const rows of chunks(ticketRows)) await tx.insert(tickets).values(rows);
        for (const rows of chunks(messageRows)) {
            await tx.insert(ticketMessages).values(rows);
        }
        for (const rows of chunks(triageRows)) {
            await tx.insert(triageResults).values(rows);
        }
    });

    return {
        customers: data.customers.length,
        tickets: ticketRows.length,
        triageResults: triageRows.length,
    };
}
