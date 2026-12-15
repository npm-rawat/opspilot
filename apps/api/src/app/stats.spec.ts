import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ApiError, DemoLoginResponse } from '@opspilot/shared/contracts';
import { DATABASE, llmCalls } from '@opspilot/shared/db';
import { seedDemoData } from '@opspilot/triage/api';
import { Priority, TriageStats } from '@opspilot/triage/contracts';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { AppModule } from './app.module';
import { configureApp } from './configure-app';
import { createTestDatabase, demoFixture } from './testing/test-database';

const sum = (counts: Record<string, number>) =>
    Object.values(counts).reduce((total, n) => total + n, 0);

describe('stats endpoints', () => {
    let app: INestApplication;
    let database: Awaited<ReturnType<typeof createTestDatabase>>;
    let token: string;
    const fixture = demoFixture();
    // Noon, so that whole-minute ages stay on the day they were meant for.
    const now = new Date(`${new Date().toISOString().slice(0, 10)}T12:00:00Z`);
    const today = now.toISOString().slice(0, 10);

    const get = (query = '') =>
        request(app.getHttpServer())
            .get(`/api/v1/stats/triage${query}`)
            .auth(token, { type: 'bearer' });
    const stats = async (query = '') => TriageStats.parse((await get(query)).body);

    beforeAll(async () => {
        process.env['LOG_LEVEL'] = 'silent';
        database = await createTestDatabase();
        await seedDemoData(database.db, fixture, now);
        const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
            .overrideProvider(DATABASE)
            .useValue(database.db)
            .compile();
        app = moduleRef.createNestApplication();
        configureApp(app);
        await app.init();
        const login = await request(app.getHttpServer())
            .post('/api/v1/auth/demo')
            .send({ role: 'agent' });
        token = DemoLoginResponse.parse(login.body).token;
    }, 60_000);

    afterAll(async () => {
        await app?.close();
        await database?.close();
    });

    it('needs a token', async () => {
        await request(app.getHttpServer()).get('/api/v1/stats/triage').expect(401);
    });

    it('counts the seeded tickets over the last 90 days', async () => {
        const body = await stats();

        expect(body.to).toBe(today);
        expect(body.volume).toHaveLength(90);
        expect(body.volume[0].date).toBe(body.from);
        expect(body.volume[89].date).toBe(today);
        const created = body.volume.reduce((total, day) => total + day.created, 0);
        expect(created).toBe(body.tickets.total);
        expect(sum(body.byPriority)).toBe(body.tickets.total - body.tickets.unlabelled);
        expect(sum(body.byCategory)).toBe(sum(body.byPriority));
        expect(Object.keys(body.byPriority).sort()).toEqual([...Priority.options].sort());
        // Seeded labels are not a model's, so there is nothing to override yet.
        expect(body.overrides).toMatchObject({ suggested: 0, corrected: 0 });
        expect(body.reviews).toEqual({
            approve: 0,
            edit: 0,
            reject: 0,
            meanEditRatio: null,
        });
        expect(body.llm).toMatchObject({ calls: 0, latencyP50Ms: null, byTask: [] });
    });

    it('limits every count to the range asked for', async () => {
        const all = await stats();
        const one = await stats(`?from=${today}&to=${today}`);

        expect(one.volume).toEqual([all.volume[89]]);
        expect(one.tickets.total).toBe(all.volume[89].created);
        const past = await stats('?from=2000-01-01&to=2000-01-31');
        expect(past.tickets).toEqual({ total: 0, unlabelled: 0 });
        expect(past.volume).toHaveLength(31);
    });

    it('reports overrides, reviews and model calls', async () => {
        const { db } = database;
        const call = {
            requestId: 'r',
            module: 'triage',
            task: 'classify',
            provider: 'fake',
            model: 'fake',
            promptVersion: 'v1',
            inputTokens: 100,
            outputTokens: 20,
            status: 'ok' as const,
        };
        const [first] = await db
            .insert(llmCalls)
            .values([
                { ...call, latencyMs: 100 },
                { ...call, latencyMs: 300, isFallback: true },
                { ...call, latencyMs: 9000, status: 'timeout' as const },
                { ...call, latencyMs: 50, task: 'draft' },
                // Another module's calls are not the triage dashboard's.
                { ...call, latencyMs: 1, module: 'other' },
            ])
            .returning({ id: llmCalls.id });
        // Two model suggestions, one of them corrected on two labels.
        await db.execute(sql`
            update triage_results set llm_call_id = ${first.id}, created_at = now()
            where id in (select id from triage_results order by id limit 2)`);
        await db.execute(sql`
            update triage_results
            set overrides = '{"team":{"from":"billing","to":"identity"},
                "priority":{"from":"low","to":"high"}}'
            where id = (select id from triage_results order by id limit 1)`);
        await db.execute(sql`
            insert into drafts (ticket_id, status)
            select id, 'ready' from tickets order by id limit 3`);
        await db.execute(sql`
            insert into draft_reviews (draft_id, user_id, action, edit_ratio)
            select d.id, (select id from users limit 1), v.action::review_action, v.ratio
            from (select id, row_number() over (order by id) as n from drafts) d
            join (values (1, 'approve', null::real), (2, 'edit', 0.2), (3, 'edit', 0.4))
                as v(n, action, ratio) using (n)`);

        const body = await stats();

        expect(body.overrides).toEqual({
            suggested: 2,
            corrected: 1,
            byField: { category: 0, priority: 1, sentiment: 0, team: 1 },
        });
        expect(body.reviews).toMatchObject({ approve: 1, edit: 2, reject: 0 });
        expect(body.reviews.meanEditRatio).toBeCloseTo(0.3);
        expect(body.llm).toMatchObject({
            calls: 4,
            failed: 1,
            fallbacks: 1,
            inputTokens: 400,
            outputTokens: 80,
            latencyP50Ms: 100,
        });
        expect(body.llm.byTask.map((task) => [task.task, task.calls])).toEqual([
            ['classify', 3],
            ['draft', 1],
        ]);
        expect(body.llm.byTask[0]).toMatchObject({
            latencyP50Ms: 200,
            latencyP95Ms: 290,
        });
    });

    it.each([
        '?from=yesterday',
        '?from=2026-02-30',
        '?from=2026-05-02&to=2026-05-01',
        '?from=2020-01-01&to=2026-01-01',
    ])('rejects %s', async (query) => {
        const res = await get(query).expect(400);
        expect(ApiError.parse(res.body).code).toBe('validation_failed');
    });
});
