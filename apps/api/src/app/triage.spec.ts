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
import { TicketDetail, type TicketStatus } from '@opspilot/triage/contracts';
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
                promptVersion: 'v1',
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
});
