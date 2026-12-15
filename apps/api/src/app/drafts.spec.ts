import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ApiError, DemoLoginResponse, LlmQuota } from '@opspilot/shared/contracts';
import { DATABASE, llmCalls } from '@opspilot/shared/db';
import {
    DbCallLog,
    FakeProvider,
    LLM_ROUTER,
    LlmError,
    type LlmProvider,
    LlmRouter,
} from '@opspilot/shared/llm';
import { draftReviews, drafts, seedDemoData } from '@opspilot/triage/api';
import { DraftEvent, TicketDetail, type TicketStatus } from '@opspilot/triage/contracts';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { AppModule } from './app.module';
import { configureApp } from './configure-app';
import { createTestDatabase, demoFixture } from './testing/test-database';

const REPLY = ['Hi there,\n', 'we are looking into it.'];

describe('draft endpoints', () => {
    let app: INestApplication;
    let database: Awaited<ReturnType<typeof createTestDatabase>>;
    let token: string;
    const fixture = demoFixture();

    let write: () => Iterable<string>;
    const routes: { draft: LlmProvider[] } = { draft: [] };
    const options = { dailyCallCap: 1000, sleep: async () => undefined };
    const fake = new FakeProvider(() => write());

    const unused = new Set<string>();
    const ticketWith = (status: TicketStatus) => {
        const found = fixture.tickets.find(
            (t) => t.status === status && !unused.has(t.id),
        );
        if (!found) throw new Error(`no ${status} ticket left`);
        unused.add(found.id);
        return found.id;
    };

    const post = (url: string, body?: object) =>
        request(app.getHttpServer())
            .post(`/api/v1${url}`)
            .auth(token, { type: 'bearer' })
            .send(body);
    const draft = async (ticketId: string) => {
        const res = await post(`/tickets/${ticketId}/drafts/stream`).expect(200);
        expect(res.headers['content-type']).toContain('text/event-stream');
        return res.text
            .split('\n\n')
            .filter(Boolean)
            .map((event) => DraftEvent.parse(JSON.parse(event.replace(/^data: /, ''))));
    };
    const draftId = async (ticketId: string) => {
        const [first] = await draft(ticketId);
        if (first.type !== 'start') throw new Error(`no draft: ${first.type}`);
        return first.draftId;
    };
    const review = (id: string, body: object) => post(`/drafts/${id}/review`, body);
    const code = (body: unknown) => ApiError.parse(body).code;
    const stored = async (id: string) =>
        (await database.db.select().from(drafts).where(eq(drafts.id, id)))[0];
    const reviewOf = async (id: string) =>
        (
            await database.db
                .select()
                .from(draftReviews)
                .where(eq(draftReviews.draftId, id))
        )[0];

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
        routes.draft = [fake];
        options.dailyCallCap = 1000;
        write = () => REPLY;
    });

    afterAll(async () => {
        await app?.close();
        await database?.close();
    });

    describe('reopen', () => {
        const reopen = (id: string, as = token) =>
            request(app.getHttpServer())
                .post(`/api/v1/tickets/${id}/reopen`)
                .auth(as, { type: 'bearer' });
        const adminToken = async () => {
            const login = await request(app.getHttpServer())
                .post('/api/v1/auth/demo')
                .send({ role: 'admin' });
            return DemoLoginResponse.parse(login.body).token;
        };

        it('lets only an admin take a resolved ticket back', async () => {
            const id = ticketWith('resolved');
            const refused = await reopen(id).expect(403);
            expect(code(refused.body)).toBe('forbidden');

            const admin = await adminToken();
            const ticket = TicketDetail.parse((await reopen(id, admin).expect(200)).body);

            expect(ticket).toMatchObject({ status: 'triaged', resolvedAt: null });
            expect(ticket.reopenedAt).toBeTruthy();
            const again = await reopen(id, admin).expect(409);
            expect(code(again.body)).toBe('ticket_not_resolved');
        });

        it('records who replied', async () => {
            const res = await post(`/tickets/${ticketWith('triaged')}/replies`, {
                body: 'Sorted for you.',
            }).expect(200);

            expect(TicketDetail.parse(res.body).messages.at(-1)).toMatchObject({
                author: 'agent',
                authorName: 'Demo Agent',
            });
        });
    });

    describe('stream', () => {
        it('sends the reply in pieces and stores it', async () => {
            const id = ticketWith('triaged');
            const events = await draft(id);

            expect(events.map((e) => e.type)).toEqual([
                'start',
                'token',
                'token',
                'done',
            ]);
            const [first] = events;
            if (first.type !== 'start') throw new Error('expected a start event');
            const row = await stored(first.draftId);
            expect(row).toMatchObject({ status: 'ready', body: REPLY.join('') });
            const [call] = await database.db
                .select()
                .from(llmCalls)
                .where(eq(llmCalls.id, row.llmCallId!));
            expect(call).toMatchObject({
                task: 'draft',
                promptVersion: 'v1',
                status: 'ok',
            });
        });

        it('keeps the partial text of a draft that breaks', async () => {
            write = function* () {
                yield 'Half a ';
                throw new LlmError('error', 'down', { httpStatus: 500 });
            };
            const events = await draft(ticketWith('triaged'));
            expect(events.at(-1)).toEqual({
                type: 'error',
                code: 'draft_interrupted',
                retryable: true,
            });
            const [first] = events;
            if (first.type !== 'start') throw new Error('expected a start event');
            expect(await stored(first.draftId)).toMatchObject({
                status: 'failed',
                body: 'Half a ',
            });
        });

        it('reports why nothing could be written', async () => {
            routes.draft = [];
            expect(await draft(ticketWith('triaged'))).toEqual([
                { type: 'error', code: 'llm_not_configured', retryable: false },
            ]);
            routes.draft = [fake];
            options.dailyCallCap = 0;
            expect(await draft(ticketWith('triaged'))).toEqual([
                { type: 'error', code: 'llm_daily_cap', retryable: false },
            ]);
        });

        it('drafts a ticket that has no labels yet', async () => {
            const [first] = await draft(ticketWith('new'));
            expect(first.type).toBe('start');
        });

        it('refuses before streaming when there is nothing to draft', async () => {
            const stream = (id: string) => post(`/tickets/${id}/drafts/stream`);
            const late = await stream(ticketWith('resolved')).expect(409);
            expect(code(late.body)).toBe('ticket_resolved');
            await stream('99999999-9999-4999-8999-999999999999').expect(404);
            await request(app.getHttpServer())
                .post(`/api/v1/tickets/${ticketWith('triaged')}/drafts/stream`)
                .expect(401);
        });
    });

    describe('review', () => {
        it('resolves the ticket on approval and adds the reply', async () => {
            const id = ticketWith('triaged');
            const draftOf = await draftId(id);
            const res = await review(draftOf, { action: 'approve' }).expect(200);
            const ticket = TicketDetail.parse(res.body);

            expect(ticket.status).toBe('resolved');
            expect(ticket.resolvedAt).not.toBeNull();
            expect(ticket.latestDraft?.status).toBe('approved');
            expect(ticket.messages.at(-1)).toMatchObject({
                author: 'agent',
                body: REPLY.join(''),
            });
            expect(await reviewOf(draftOf)).toMatchObject({
                action: 'approve',
                editRatio: 0,
            });
            const again = await review(draftOf, { action: 'approve' }).expect(409);
            expect(code(again.body)).toBe('ticket_resolved');
        });

        it('keeps the draft and records how much an edit changed', async () => {
            const draftOf = await draftId(ticketWith('triaged'));
            const res = await review(draftOf, {
                action: 'edit',
                finalBody: 'Hi, fixed.',
            }).expect(200);

            expect(TicketDetail.parse(res.body).messages.at(-1)?.body).toBe('Hi, fixed.');
            expect(await stored(draftOf)).toMatchObject({
                status: 'edited',
                body: REPLY.join(''),
            });
            expect((await reviewOf(draftOf)).editRatio).toBeGreaterThan(0);
        });

        it('leaves the ticket open on rejection, and only once', async () => {
            const draftOf = await draftId(ticketWith('triaged'));
            const res = await review(draftOf, {
                action: 'reject',
                reason: 'Wrong tone',
            }).expect(200);
            expect(TicketDetail.parse(res.body).status).toBe('triaged');
            expect((await reviewOf(draftOf)).rejectReason).toBe('Wrong tone');
            const again = await review(draftOf, { action: 'approve' }).expect(409);
            expect(code(again.body)).toBe('draft_not_reviewable');
        });

        it('takes only the newest draft', async () => {
            const id = ticketWith('triaged');
            const older = await draftId(id);
            await draftId(id);
            const res = await review(older, { action: 'approve' }).expect(409);
            expect(code(res.body)).toBe('draft_superseded');
        });

        it('will not approve half a reply', async () => {
            write = function* () {
                yield 'Half';
                throw new LlmError('error', 'down', { httpStatus: 500 });
            };
            const draftOf = await draftId(ticketWith('triaged'));
            const res = await review(draftOf, { action: 'approve' }).expect(409);
            expect(code(res.body)).toBe('draft_not_reviewable');
            await review(draftOf, { action: 'edit', finalBody: 'Whole.' }).expect(200);
        });

        it('validates the decision', async () => {
            const draftOf = await draftId(ticketWith('triaged'));
            await review(draftOf, { action: 'reject', reason: '  ' }).expect(400);
            await review(draftOf, { action: 'edit' }).expect(400);
            await review('99999999-9999-4999-8999-999999999999', {
                action: 'approve',
            }).expect(404);
        });
    });

    describe('rich replies', () => {
        const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
        const upload = (ticketId: string, data: Buffer, name = 'shot.png') =>
            request(app.getHttpServer())
                .post(`/api/v1/tickets/${ticketId}/attachments`)
                .auth(token, { type: 'bearer' })
                .attach('file', data, name);
        const read = (id: string) =>
            request(app.getHttpServer())
                .get(`/api/v1/attachments/${id}`)
                .auth(token, { type: 'bearer' });
        const reply = (src: string) => ({
            type: 'doc',
            content: [
                { type: 'paragraph', content: [{ type: 'text', text: 'See this.' }] },
                { type: 'image', attrs: { src, alt: 'shot.png' } },
            ],
        });

        it('stores a file, sends it in a reply and drops the unused ones', async () => {
            const id = ticketWith('triaged');
            const kept = (await upload(id, png).expect(201)).body as { id: string };
            const unused = (await upload(id, png).expect(201)).body as { id: string };
            const draftOf = await draftId(id);
            const doc = reply(`attachment:${kept.id}`);
            const res = await review(draftOf, {
                action: 'edit',
                finalBody: 'ignored',
                finalDoc: doc,
            }).expect(200);

            expect(TicketDetail.parse(res.body).messages.at(-1)).toMatchObject({
                body: 'See this.\n\n[image: shot.png]',
                doc,
            });
            const file = await read(kept.id).expect(200);
            expect(file.headers['content-type']).toBe('image/png');
            expect(file.body).toEqual(png);
            await read(unused.id).expect(404);
        });

        it('goes by the content of a file, not its name', async () => {
            const res = await upload(
                ticketWith('triaged'),
                Buffer.from('<svg onload=alert(1)>'),
            ).expect(415);
            expect(code(res.body)).toBe('unsupported_file');
        });

        it('refuses a file of another ticket and unsafe documents', async () => {
            const other = (await upload(ticketWith('triaged'), png)).body as {
                id: string;
            };
            const draftOf = await draftId(ticketWith('triaged'));
            const edit = (finalDoc: object) =>
                review(draftOf, { action: 'edit', finalBody: 'x', finalDoc });
            const res = await edit(reply(`attachment:${other.id}`)).expect(400);
            expect(code(res.body)).toBe('unknown_attachment');
            await edit(reply('https://example.com/pixel.png')).expect(400);
        });

        it('reports the calls made today against the limits', async () => {
            await draft(ticketWith('triaged'));
            const res = await request(app.getHttpServer())
                .get('/api/v1/llm/quota')
                .auth(token, { type: 'bearer' })
                .expect(200);
            const quota = LlmQuota.parse(res.body);
            expect(quota.app.used).toBeGreaterThan(0);
            expect(quota.models).toEqual([
                expect.objectContaining({
                    model: 'fake-1',
                    tasks: [{ task: 'draft', fallback: false }],
                }),
            ]);
        });
    });

    describe('tickets by key and replies without a draft', () => {
        const get = (path: string) =>
            request(app.getHttpServer())
                .get(`/api/v1/${path}`)
                .auth(token, { type: 'bearer' });

        it('finds a ticket by its key, in the URL and in search', async () => {
            const id = ticketWith('triaged');
            const ticket = TicketDetail.parse((await get(`tickets/${id}`)).body);
            const key = `OPS-${ticket.number}`;

            const byKey = await get(`tickets/${key.toLowerCase()}`).expect(200);
            expect(byKey.body.id).toBe(id);
            const found = await get(`tickets?q=${key}`).expect(200);
            expect(found.body.items.map((t: { id: string }) => t.id)).toEqual([id]);
            await get('tickets/OPS-999999').expect(404);
        });

        it('sends a reply the agent wrote, once', async () => {
            const id = ticketWith('triaged');
            const send = () =>
                request(app.getHttpServer())
                    .post(`/api/v1/tickets/${id}/replies`)
                    .auth(token, { type: 'bearer' })
                    .send({ body: 'I wrote this.' });
            const res = await send().expect(200);
            const ticket = TicketDetail.parse(res.body);
            expect(ticket.status).toBe('resolved');
            expect(ticket.messages.at(-1)).toMatchObject({
                author: 'agent',
                body: 'I wrote this.',
            });
            expect(code((await send().expect(409)).body)).toBe('ticket_resolved');
        });
    });

    describe('proofreading', () => {
        const refine = (ticketId: string, texts: string[]) =>
            post(`/tickets/${ticketId}/refine`, { texts });

        it('returns the corrected pieces, and only as many as it was given', async () => {
            const id = ticketWith('triaged');
            write = () => ({ texts: ['Hello ', 'world'] }) as never;
            const res = await refine(id, ['helo ', 'wrold']).expect(200);
            expect(res.body).toEqual({ texts: ['Hello ', 'world'] });

            write = () => ({ texts: ['one only'] }) as never;
            const bad = await refine(id, ['a', 'b']).expect(503);
            expect(code(bad.body)).toBe('llm_unavailable');
        });
    });
});
