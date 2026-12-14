import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ApiError, DemoLoginResponse } from '@opspilot/shared/contracts';
import { DATABASE, llmCalls } from '@opspilot/shared/db';
import {
    DbCallLog,
    FakeProvider,
    LLM_ROUTER,
    LlmError,
    type LlmProvider,
    LlmRouter,
} from '@opspilot/shared/llm';
import { seedDemoData, triageResults } from '@opspilot/triage/api';
import {
    TicketDetail,
    TicketIds,
    TicketListResponse,
    type TicketStatus,
    TriageOverview,
} from '@opspilot/triage/contracts';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { AppModule } from './app.module';
import { configureApp } from './configure-app';
import { createTestDatabase, demoFixture } from './testing/test-database';

const SUGGESTION = {
    reasoning: 'One user is blocked.',
    category: 'bug',
    priority: 'high',
    sentiment: 'negative',
    team: 'engineering',
    summary: 'Customer cannot save comments.',
    confidence: 0.9,
    highlight: 'cannot save',
};

describe('triage endpoints', () => {
    let app: INestApplication;
    let database: Awaited<ReturnType<typeof createTestDatabase>>;
    let token: string;
    const fixture = demoFixture();

    // The real router with a fake provider: no test ever reaches a real model, even
    // when API keys are present in the environment.
    let answer: () => unknown;
    const routes: { classify: LlmProvider[] } = { classify: [] };
    const options = { dailyCallCap: 1000, sleep: async () => undefined };
    const fake = new FakeProvider(() => answer());

    const unused = new Set<string>();
    /** A seeded ticket with this status that no earlier test has touched. */
    const ticketWith = (status: TicketStatus) => {
        const found = fixture.tickets.find(
            (t) => t.status === status && !unused.has(t.id),
        );
        if (!found) throw new Error(`no ${status} ticket left`);
        unused.add(found.id);
        return found.id;
    };

    const path = (id: string) => `/api/v1/tickets/${id}/triage`;
    const classify = (id: string) =>
        request(app.getHttpServer()).post(path(id)).auth(token, { type: 'bearer' });
    const correct = (id: string, body: object) =>
        request(app.getHttpServer())
            .patch(path(id))
            .auth(token, { type: 'bearer' })
            .send(body);
    const detail = async (id: string) => {
        const res = await request(app.getHttpServer())
            .get(`/api/v1/tickets/${id}`)
            .auth(token, { type: 'bearer' })
            .expect(200);
        return TicketDetail.parse(res.body);
    };
    const rows = (id: string) =>
        database.db.select().from(triageResults).where(eq(triageResults.ticketId, id));

    beforeAll(async () => {
        process.env['LOG_LEVEL'] = 'silent';
        // The per-IP limit has its own tests.
        process.env['LLM_IP_CALLS_PER_MINUTE'] = '1000';
        process.env['LLM_IP_CALLS_PER_DAY'] = '1000';
        database = await createTestDatabase();
        await seedDemoData(database.db, fixture);
        const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
            .overrideProvider(DATABASE)
            .useValue(database.db)
            .overrideProvider(LLM_ROUTER)
            .useValue(new LlmRouter(routes, new DbCallLog(database.db), options))
            .compile();
        app = moduleRef.createNestApplication();
        configureApp(app);
        await app.init();
        const login = await request(app.getHttpServer())
            .post('/api/v1/auth/demo')
            .send({ role: 'agent' });
        token = DemoLoginResponse.parse(login.body).token;
    }, 60_000);

    beforeEach(() => {
        routes.classify = [fake];
        options.dailyCallCap = 1000;
        answer = () => SUGGESTION;
    });

    afterAll(async () => {
        await app?.close();
        await database?.close();
    });

    describe('POST', () => {
        it('stores the suggestion and logs the call', async () => {
            const id = ticketWith('new');
            const res = await classify(id).set('x-request-id', 'triage-1').expect(200);
            const ticket = TicketDetail.parse(res.body);
            expect(ticket.status).toBe('triaged');
            expect(ticket.triage).toMatchObject({
                category: 'bug',
                priority: 'high',
                team: 'engineering',
                summary: SUGGESTION.summary,
                highlight: SUGGESTION.highlight,
                overrides: null,
            });
            expect(ticket.triage?.confidence).toBeCloseTo(0.9);

            const [call] = await database.db
                .select()
                .from(llmCalls)
                .where(eq(llmCalls.requestId, 'triage-1'));
            expect(call).toMatchObject({
                module: 'triage',
                task: 'classify',
                promptVersion: 'v2',
                status: 'ok',
                inputTokens: 100,
            });
            expect((await rows(id))[0].llmCallId).toBe(call.id);
        });

        it('adds a row on re-triage and keeps only the newest current', async () => {
            const id = ticketWith('new');
            await classify(id).expect(200);
            answer = () => ({ ...SUGGESTION, priority: 'low' });
            await classify(id).expect(200);
            const all = await rows(id);
            expect(all).toHaveLength(2);
            expect(all.filter((r) => r.isCurrent)).toEqual([
                expect.objectContaining({ priority: 'low' }),
            ]);
        });

        it('leaves a resolved ticket resolved', async () => {
            const id = ticketWith('resolved');
            await classify(id).expect(200);
            expect((await detail(id)).status).toBe('resolved');
        });

        it('flags a new ticket for manual triage when the model keeps failing', async () => {
            answer = () => ({ ...SUGGESTION, confidence: 7 });
            const id = ticketWith('new');
            const res = await classify(id).expect(503);
            expect(ApiError.parse(res.body).code).toBe('llm_unavailable');
            expect(await detail(id)).toMatchObject({
                status: 'needs_manual',
                triage: null,
            });
        });

        it('keeps existing labels when re-triage fails', async () => {
            answer = () => {
                throw new LlmError('error', 'down', { httpStatus: 500 });
            };
            const id = ticketWith('triaged');
            const before = await detail(id);
            await classify(id).expect(503);
            expect(await detail(id)).toEqual(before);
        });

        it('does not flag tickets when no provider is configured', async () => {
            routes.classify = [];
            const id = ticketWith('new');
            const res = await classify(id).expect(503);
            expect(ApiError.parse(res.body).code).toBe('llm_not_configured');
            expect((await detail(id)).status).toBe('new');
        });

        it('stops at the daily call cap', async () => {
            options.dailyCallCap = 0;
            const id = ticketWith('new');
            const res = await classify(id).expect(429);
            expect(ApiError.parse(res.body).code).toBe('llm_daily_cap');
            expect((await detail(id)).status).toBe('new');
        });

        it('needs a known ticket and a token', async () => {
            await classify('99999999-9999-4999-8999-999999999999').expect(404);
            await request(app.getHttpServer())
                .post(path(ticketWith('new')))
                .expect(401);
        });
    });

    describe('PATCH', () => {
        it('records what the agent changed', async () => {
            const id = ticketWith('new');
            await classify(id).expect(200);

            await correct(id, { priority: 'low' }).expect(200);
            const res = await correct(id, { priority: 'urgent' }).expect(200);
            expect(TicketDetail.parse(res.body).triage).toMatchObject({
                priority: 'urgent',
                category: 'bug',
                overrides: { priority: { from: 'high', to: 'urgent' } },
            });
        });

        it('forgets a correction that restores the suggestion', async () => {
            const id = ticketWith('new');
            await classify(id).expect(200);
            await correct(id, { category: 'performance' }).expect(200);
            const res = await correct(id, { category: 'bug' }).expect(200);
            expect(TicketDetail.parse(res.body).triage?.overrides).toBeNull();
        });

        it('labels an untriaged ticket by hand only with all four labels', async () => {
            const id = ticketWith('new');
            const partial = await correct(id, { priority: 'low' }).expect(400);
            expect(ApiError.parse(partial.body).code).toBe('validation_failed');

            const res = await correct(id, {
                category: 'billing',
                priority: 'low',
                sentiment: 'neutral',
                team: 'billing',
            }).expect(200);
            const ticket = TicketDetail.parse(res.body);
            expect(ticket.status).toBe('triaged');
            expect(ticket.triage).toMatchObject({
                category: 'billing',
                confidence: null,
                overrides: null,
            });
        });

        it('rejects an empty or unknown correction', async () => {
            const id = ticketWith('triaged');
            await correct(id, {}).expect(400);
            await correct(id, { priority: 'now' }).expect(400);
        });
    });

    describe('autopilot', () => {
        const send = (url: string, body: object = {}) =>
            request(app.getHttpServer())
                .post(`/api/v1${url}`)
                .auth(token, { type: 'bearer' })
                .send(body);
        const engage = async (minConfidence: number) =>
            TicketIds.parse(
                (await send('/triage/autopilot', { minConfidence }).expect(200)).body,
            ).ticketIds;
        const overview = async () =>
            TriageOverview.parse(
                (
                    await request(app.getHttpServer())
                        .get('/api/v1/triage/overview')
                        .auth(token, { type: 'bearer' })
                        .expect(200)
                ).body,
            );

        it('approves sure suggestions and leaves urgent and unsure ones', async () => {
            const [sure, unsure, urgent] = ['new', 'new', 'new'].map(() =>
                ticketWith('new'),
            );
            await classify(sure).expect(200);
            answer = () => ({ ...SUGGESTION, confidence: 0.85 });
            await classify(unsure).expect(200);
            answer = () => ({ ...SUGGESTION, priority: 'urgent', confidence: 0.99 });
            await classify(urgent).expect(200);
            const before = await overview();

            const approved = await engage(0.9);

            expect(approved).toContain(sure);
            expect(approved).not.toContain(unsure);
            expect(approved).not.toContain(urgent);
            expect((await detail(sure)).triage?.approvedBy).toBe('autopilot');
            const after = await overview();
            expect(after.needsYou).toBe(before.needsYou - approved.length);
            expect(after.autopiloted).toBe(approved.length);

            await send('/triage/autopilot/undo', { ticketIds: approved }).expect(200);
            expect((await detail(sure)).triage?.approvedBy).toBeNull();
        });

        it('lets an agent approve, and asks again after a correction', async () => {
            const id = ticketWith('new');
            const early = await send(`/tickets/${id}/triage/approve`).expect(409);
            expect(ApiError.parse(early.body).code).toBe('not_triaged');

            await classify(id).expect(200);
            await send(`/tickets/${id}/triage/approve`).expect(200);
            expect((await detail(id)).triage?.approvedBy).toBe('agent');

            await correct(id, { priority: 'low' }).expect(200);
            expect((await detail(id)).triage?.approvedBy).toBeNull();
        });

        it('lists only what still needs a person, with a quote for each', async () => {
            const get = (query: string) =>
                request(app.getHttpServer())
                    .get(`/api/v1/tickets?pageSize=100${query}`)
                    .auth(token, { type: 'bearer' })
                    .expect(200);
            const all = TicketListResponse.parse((await get('')).body);
            const mine = TicketListResponse.parse((await get('&needsYou=true')).body);

            expect(mine.total).toBeLessThan(all.total);
            expect(mine.items.every((t) => !t.triage?.approvedBy)).toBe(true);
            expect(mine.items.every((t) => t.status !== 'resolved')).toBe(true);
            expect(mine.items[0].quote).not.toBeNull();
        });

        it('filters and counts by who approved', async () => {
            const id = ticketWith('new');
            await classify(id).expect(200);
            const before = await overview();
            await send(`/tickets/${id}/triage/approve`).expect(200);
            const after = await overview();
            expect(after.approved.agent).toBe(before.approved.agent + 1);
            expect(after.approved.autopilot).toBe(before.approved.autopilot);

            const res = await request(app.getHttpServer())
                .get('/api/v1/tickets?pageSize=100&approvedBy=agent')
                .auth(token, { type: 'bearer' })
                .expect(200);
            const list = TicketListResponse.parse(res.body);
            expect(list.total).toBe(after.approved.agent);
            expect(list.items.map((t) => t.id)).toContain(id);
            expect(list.items.every((t) => t.triage?.approvedBy === 'agent')).toBe(true);
        });

        it('filters and counts by AI confidence', async () => {
            const server = app.getHttpServer();
            const auth = { authorization: `Bearer ${token}` };
            const overview = TriageOverview.parse(
                (await request(server).get('/api/v1/triage/overview').set(auth)).body,
            );
            const sure = overview.scores.slice(90).reduce((sum, n) => sum + n, 0);

            const response = await request(server)
                .get('/api/v1/tickets?pageSize=100&confidenceMin=90&confidenceMax=100')
                .set(auth)
                .expect(200);
            const list = TicketListResponse.parse(response.body);

            expect(list.total).toBe(sure);
            expect(list.items.every((t) => t.triage!.confidence! >= 0.895)).toBe(true);
            await request(server)
                .get('/api/v1/tickets?confidenceMin=101')
                .set(auth)
                .expect(400);
        });

        it('lists everything approved, then resets a ticket to new', async () => {
            const server = app.getHttpServer();
            const auth = { authorization: `Bearer ${token}` };
            const overview = async () =>
                TriageOverview.parse(
                    (await request(server).get('/api/v1/triage/overview').set(auth)).body,
                );
            const { approved } = await overview();
            const all = await request(server)
                .get('/api/v1/tickets?approvedBy=any')
                .set(auth)
                .expect(200);
            const list = TicketListResponse.parse(all.body);
            expect(list.total).toBe(approved.agent + approved.autopilot);

            const { id } = list.items.find((t) => t.status !== 'resolved')!;
            const response = await request(server)
                .delete(`/api/v1/tickets/${id}/triage`)
                .set(auth)
                .expect(200);
            const reset = TicketDetail.parse(response.body);
            expect(reset.status).toBe('new');
            expect(reset.triage).toBeNull();
        });

        it('rejects a threshold outside the allowed range', async () => {
            await send('/triage/autopilot', { minConfidence: 0.1 }).expect(400);
        });
    });
});
