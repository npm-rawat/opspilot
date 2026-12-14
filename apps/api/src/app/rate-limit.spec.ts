import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ApiError, DemoLoginResponse, LlmAllowance } from '@opspilot/shared/contracts';
import { DATABASE } from '@opspilot/shared/db';
import { DbCallLog, LLM_ROUTER, LlmRouter } from '@opspilot/shared/llm';
import { seedDemoData } from '@opspilot/triage/api';
import request from 'supertest';
import { AppModule } from './app.module';
import { configureApp } from './configure-app';
import { createTestDatabase, demoFixture } from './testing/test-database';

const UNKNOWN = '99999999-9999-4999-8999-999999999999';
const AI_ROUTES = [
    `/tickets/${UNKNOWN}/triage`,
    `/tickets/${UNKNOWN}/drafts/stream`,
    `/tickets/${UNKNOWN}/refine`,
];

describe('per-IP limit on AI routes', () => {
    let app: INestApplication;
    let database: Awaited<ReturnType<typeof createTestDatabase>>;
    let token: string;

    /** An unknown ticket, so an allowed call ends in 404 without any model. */
    const post = (route: string, ip: string) =>
        request(app.getHttpServer())
            .post(`/api/v1${route}`)
            .auth(token, { type: 'bearer' })
            .set('cf-connecting-ip', ip)
            .send({ texts: ['helo'] });

    beforeAll(async () => {
        process.env['LOG_LEVEL'] = 'silent';
        process.env['CLIENT_IP_HEADER'] = 'CF-Connecting-IP';
        process.env['LLM_IP_CALLS_PER_MINUTE'] = '3';
        database = await createTestDatabase();
        await seedDemoData(database.db, demoFixture());
        const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
            .overrideProvider(DATABASE)
            .useValue(database.db)
            .overrideProvider(LLM_ROUTER)
            .useValue(
                new LlmRouter({}, new DbCallLog(database.db), { dailyCallCap: 1000 }),
            )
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

    it('shares one allowance between them and then answers 429', async () => {
        for (const route of AI_ROUTES) await post(route, '203.0.113.1').expect(404);
        for (const route of AI_ROUTES) {
            const res = await post(route, '203.0.113.1').expect(429);
            const error = ApiError.parse(res.body);
            expect(error.code).toBe('rate_limited');
            expect(error.message).toMatch(
                /^Too many AI requests .+ (second|minute)s?\.$/,
            );
            expect(error.requestId).toBe(res.headers['x-request-id']);
            expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
        }
    });

    it('says what is left without using any of it', async () => {
        const allowance = async (ip: string) => {
            const res = await request(app.getHttpServer())
                .get('/api/v1/llm/allowance')
                .auth(token, { type: 'bearer' })
                .set('cf-connecting-ip', ip)
                .expect(200);
            return LlmAllowance.parse(res.body);
        };
        const fresh = { limit: 3, remaining: 3, retryAfterSeconds: 0 };
        expect(await allowance('203.0.113.4')).toEqual(fresh);
        expect(await allowance('203.0.113.4')).toEqual(fresh);
        const spent = await allowance('203.0.113.1');
        expect(spent.remaining).toBe(0);
        expect(spent.retryAfterSeconds).toBeGreaterThan(0);
    });

    it('leaves other visitors and other routes alone', async () => {
        await post(AI_ROUTES[0], '203.0.113.2').expect(404);
        await request(app.getHttpServer())
            .get('/api/v1/tickets')
            .auth(token, { type: 'bearer' })
            .set('cf-connecting-ip', '203.0.113.1')
            .expect(200);
    });

    it('does not count calls without a token', async () => {
        for (let i = 0; i < 5; i++) {
            await request(app.getHttpServer())
                .post(`/api/v1${AI_ROUTES[0]}`)
                .set('cf-connecting-ip', '203.0.113.3')
                .expect(401);
        }
        await post(AI_ROUTES[0], '203.0.113.3').expect(404);
    });
});
