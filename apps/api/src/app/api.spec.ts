import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
    ApiError,
    DEMO_USERS,
    DemoLoginResponse,
    Role,
} from '@opspilot/shared/contracts';
import { DATABASE } from '@opspilot/shared/db';
import { seedDemoData } from '@opspilot/triage/api';
import {
    DemoDataset,
    Priority,
    TicketDetail,
    TicketListResponse,
} from '@opspilot/triage/contracts';
import request from 'supertest';
import { AppModule } from './app.module';
import { configureApp } from './configure-app';
import { createTestDatabase, demoFixture } from './testing/test-database';

describe('API on a seeded database', () => {
    let app: INestApplication;
    let database: Awaited<ReturnType<typeof createTestDatabase>>;
    let fixture: DemoDataset;
    let token: string;

    const server = () => app.getHttpServer();
    const login = async (role: Role) => {
        const res = await request(server())
            .post('/api/v1/auth/demo')
            .send({ role })
            .expect(200);
        return DemoLoginResponse.parse(res.body);
    };
    const get = (path: string) =>
        request(server()).get(`/api/v1${path}`).auth(token, { type: 'bearer' });
    const list = async (query = '') => {
        const res = await get(`/tickets${query}`).expect(200);
        return TicketListResponse.parse(res.body);
    };
    const expectError = (body: unknown, code: string) => {
        const error = ApiError.parse(body);
        expect(error.code).toBe(code);
        expect(error.requestId).toBeTruthy();
        return error;
    };

    beforeAll(async () => {
        process.env['LOG_LEVEL'] = 'silent';
        database = await createTestDatabase();
        fixture = demoFixture();
        await seedDemoData(database.db, fixture);

        const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
            .overrideProvider(DATABASE)
            .useValue(database.db)
            .compile();
        app = moduleRef.createNestApplication();
        configureApp(app);
        await app.init();
        token = (await login('agent')).token;
    }, 60_000);

    afterAll(async () => {
        await app?.close();
        await database?.close();
    });

    describe('POST /auth/demo', () => {
        it('signs in as either demo user for a limited time', async () => {
            for (const role of Role.options) {
                const session = await login(role);
                expect(session.user).toEqual(DEMO_USERS[role]);
                expect(Date.parse(session.expiresAt)).toBeGreaterThan(Date.now());
            }
        });

        it('rejects an unknown role', async () => {
            const res = await request(server())
                .post('/api/v1/auth/demo')
                .send({ role: 'owner' })
                .expect(400);
            const error = expectError(res.body, 'validation_failed');
            expect(error.details).toEqual([expect.objectContaining({ path: 'role' })]);
        });

        it('answers malformed JSON with the error shape', async () => {
            const res = await request(server())
                .post('/api/v1/auth/demo')
                .set('content-type', 'application/json')
                .send('{"role":')
                .expect(400);
            expectError(res.body, 'bad_request');
        });
    });

    describe('request limits', () => {
        it('answers an oversized body with 413', async () => {
            const res = await request(server())
                .post('/api/v1/auth/demo')
                .send({ role: 'x'.repeat(200_000) })
                .expect(413);
            expectError(res.body, 'payload_too_large');
        });
    });

    describe('access', () => {
        it('needs a token', async () => {
            const res = await request(server()).get('/api/v1/tickets').expect(401);
            const error = expectError(res.body, 'unauthorized');
            expect(error.requestId).toBe(res.headers['x-request-id']);
        });

        it('rejects a tampered token', async () => {
            const [header, , signature] = token.split('.');
            const claims = { sub: DEMO_USERS.admin.id, name: 'x', role: 'admin' };
            const forged = Buffer.from(JSON.stringify(claims)).toString('base64url');
            const res = await request(server())
                .get('/api/v1/tickets')
                .auth(`${header}.${forged}.${signature}`, { type: 'bearer' })
                .expect(401);
            expectError(res.body, 'unauthorized');
        });

        it('lets an admin use agent routes', async () => {
            const admin = await login('admin');
            await request(server())
                .get('/api/v1/tickets')
                .auth(admin.token, { type: 'bearer' })
                .expect(200);
        });

        it('answers an unknown route with the error shape', async () => {
            const res = await get('/nothing-here').expect(404);
            expectError(res.body, 'not_found');
        });
    });

    describe('GET /tickets', () => {
        it('pages through all 500 tickets, newest first', async () => {
            const page = await list();
            expect(page).toMatchObject({ page: 1, pageSize: 20, total: 500 });
            expect(page.items).toHaveLength(20);
            const dates = page.items.map((t) => t.createdAt);
            expect(dates).toEqual([...dates].sort().reverse());

            const last = await list('?page=5&pageSize=100');
            expect(last.items).toHaveLength(100);
            expect((await list('?page=6&pageSize=100')).items).toEqual([]);
        });

        it('filters by status and labels', async () => {
            const triaged = fixture.tickets.filter(
                (t) =>
                    t.status === 'resolved' &&
                    t.labels.category === 'bug' &&
                    t.labels.priority === 'high',
            );
            const page = await list(
                '?status=resolved&category=bug&priority=high&team=engineering&pageSize=100',
            );
            expect(page.total).toBe(triaged.length);
            for (const item of page.items) {
                expect(item.status).toBe('resolved');
                expect(item.triage).toMatchObject({ category: 'bug', priority: 'high' });
            }
        });

        it('leaves untriaged tickets without labels', async () => {
            const page = await list('?status=new&pageSize=100');
            expect(page.total).toBeGreaterThan(0);
            expect(page.items.every((t) => t.triage === null)).toBe(true);
        });

        it('sorts by priority, untriaged last', async () => {
            const rank = (p: Priority) => Priority.options.indexOf(p);
            const top = await list('?sort=-priority&pageSize=100');
            const ranks = top.items.map((t) => rank(t.triage?.priority ?? 'low'));
            expect(ranks[0]).toBe(rank('urgent'));
            expect(ranks).toEqual([...ranks].sort((a, b) => b - a));

            const bottom = await list('?sort=priority&pageSize=100');
            expect(bottom.items[0].triage?.priority).toBe('low');
        });

        it('searches subjects without treating the term as a pattern', async () => {
            const word = fixture.tickets[0].subject.split(' ')[0];
            const found = await list(`?q=${encodeURIComponent(word.toUpperCase())}`);
            expect(found.total).toBeGreaterThan(0);
            for (const item of found.items) {
                expect(item.subject.toLowerCase()).toContain(word.toLowerCase());
            }
            const withUnderscore = fixture.tickets.filter((t) => t.subject.includes('_'));
            expect((await list('?q=_')).total).toBe(withUnderscore.length);
        });

        it('rejects bad queries', async () => {
            for (const query of ['?pageSize=500', '?status=open', '?colour=red']) {
                const res = await get(`/tickets${query}`).expect(400);
                expectError(res.body, 'validation_failed');
            }
        });
    });

    describe('GET /tickets/:id', () => {
        it('returns the ticket with its thread and current triage', async () => {
            const seeded = fixture.tickets.find((t) => t.status === 'triaged');
            if (!seeded) throw new Error('fixture has no triaged ticket');
            const res = await get(`/tickets/${seeded.id}`).expect(200);
            const ticket = TicketDetail.parse(res.body);
            expect(ticket.subject).toBe(seeded.subject);
            expect(ticket.messages.map((m) => m.body)).toEqual([seeded.body]);
            expect(ticket.triage).toMatchObject({ ...seeded.labels, confidence: null });
            expect(ticket.latestDraft).toBeNull();
            expect(ticket.customer.email).toMatch(/@example\.com$/);
        });

        it('answers 404 for an unknown ticket and 400 for a malformed ID', async () => {
            const missing = await get(
                '/tickets/99999999-9999-4999-8999-999999999999',
            ).expect(404);
            expectError(missing.body, 'ticket_not_found');
            const malformed = await get('/tickets/42').expect(400);
            expectError(malformed.body, 'validation_failed');
        });
    });

    describe('seeding', () => {
        it('can be repeated without duplicating rows', async () => {
            const summary = await seedDemoData(database.db, fixture);
            expect(summary.tickets).toBe(500);
            expect((await list()).total).toBe(500);
        });
    });
});
