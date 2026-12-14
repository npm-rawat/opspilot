import { Dropdown } from '@opspilot/shared/ui/dropdown';
import { provideHttpClient } from '@angular/common/http';
import {
    HttpTestingController,
    provideHttpClientTesting,
} from '@angular/common/http/testing';
import type { DebugElement } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import type { TicketDetail, TriageOverview } from '@opspilot/triage/contracts';
import { DraftPanel } from '../components/draft-panel';
import { Pager } from '../components/pager';
import { RichEditor } from '../components/rich-editor';
import { TriagePanel } from '../components/triage-panel';
import { TicketDetailPage } from './ticket-detail';
import { TicketList } from './ticket-list';

const ticket: TicketDetail = {
    id: '11111111-1111-4111-8111-111111111111',
    subject: 'Cannot save comments',
    channel: 'email',
    status: 'new',
    createdAt: '2026-12-01T10:00:00.000Z',
    resolvedAt: null,
    customer: {
        id: '22222222-2222-4222-8222-222222222222',
        name: 'Asha Verma',
        email: 'asha@example.com',
        plan: 'pro',
    },
    messages: [
        {
            id: '33333333-3333-4333-8333-333333333333',
            author: 'customer',
            body: 'The save button does nothing.',
            createdAt: '2026-12-01T10:00:00.000Z',
        },
    ],
    triage: null,
    latestDraft: null,
};

const triaged: TicketDetail = {
    ...ticket,
    status: 'triaged',
    triage: {
        id: '44444444-4444-4444-8444-444444444444',
        category: 'bug',
        priority: 'high',
        sentiment: 'negative',
        team: 'engineering',
        summary: 'Comments cannot be saved.',
        confidence: 0.9,
        overrides: null,
        approvedBy: null,
        createdAt: '2026-12-01T10:01:00.000Z',
    },
};

const overview: TriageOverview = {
    open: 1,
    needsYou: 1,
    autopiloted: 0,
    resolved: 0,
    approved: { agent: 0, autopilot: 0 },
    scores: Array<number>(101).fill(0),
    unlabelled: 0,
    nextUnlabelled: [],
    byPriority: { low: 0, medium: 0, high: 1, urgent: 0 },
    byTeam: {
        billing: 0,
        identity: 0,
        engineering: 1,
        integrations: 0,
        customer_success: 0,
    },
    candidates: [0.95],
    late: { low: 0, medium: 0, high: 1, urgent: 0 },
    runway: [],
};

const allowance = { limit: 10, remaining: 10, retryAfterSeconds: 0 };

describe('ticket pages', () => {
    let http: HttpTestingController;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [
                provideRouter([]),
                provideHttpClient(),
                provideHttpClientTesting(),
            ],
        });
        http = TestBed.inject(HttpTestingController);
    });

    afterEach(() => http.verify());

    const text = (element: HTMLElement) => element.textContent ?? '';
    const button = (element: HTMLElement, name: string) => {
        const found = [...element.querySelectorAll('button')].find((b) =>
            b.textContent?.includes(name),
        );
        if (!found) throw new Error(`no button "${name}"`);
        return found;
    };

    it('lists tickets with their labels', async () => {
        const fixture = TestBed.createComponent(TicketList);
        TestBed.tick();
        const request = http.expectOne((r) => r.url === '/api/v1/tickets');
        expect(request.request.params.get('sort')).toBe('-createdAt');
        request.flush({
            items: [
                {
                    ...triaged,
                    customer: { id: ticket.customer.id, name: 'Asha Verma', plan: 'pro' },
                    quote: {
                        before: '',
                        mark: 'The save button does nothing',
                        after: '.',
                    },
                },
            ],
            page: 1,
            pageSize: 20,
            total: 1,
        });
        http.expectOne('/api/v1/triage/overview').flush(overview);
        http.expectOne('/api/v1/llm/allowance').flush(allowance);
        await fixture.whenStable();

        expect(text(fixture.nativeElement)).toContain('Cannot save comments');
        expect(text(fixture.nativeElement)).toContain('Engineering');
        expect(text(fixture.nativeElement)).toContain('1 ticket');
        expect(text(fixture.nativeElement)).toContain('+1 late');
        expect(text(fixture.nativeElement)).not.toContain('The save button does nothing');

        button(fixture.nativeElement, 'AI Lens').click();
        await fixture.whenStable();
        expect(fixture.nativeElement.querySelector('mark')?.textContent).toBe(
            'The save button does nothing',
        );
    });

    it('adds an approval choice to Status only when a ticket matches it', async () => {
        const fixture = TestBed.createComponent(TicketList);
        TestBed.tick();
        const page = { items: [], page: 1, pageSize: 20, total: 0 };
        http.expectOne((r) => r.url === '/api/v1/tickets').flush(page);
        http.expectOne('/api/v1/triage/overview').flush({
            ...overview,
            approved: { agent: 2, autopilot: 0 },
        });
        http.expectOne('/api/v1/llm/allowance').flush(allowance);
        await fixture.whenStable();

        const status = fixture.debugElement
            .queryAll(By.directive(Dropdown))
            .map((found) => found.componentInstance as Dropdown)
            .find((dropdown) => dropdown.label() === 'Status')!;
        const texts = status.options().map((option) => option.text);
        expect(texts).toContain('Manually approved');
        expect(texts).not.toContain('Approved by Autopilot');
    });

    it('engages autopilot at the chosen threshold and reloads', async () => {
        const fixture = TestBed.createComponent(TicketList);
        TestBed.tick();
        const page = { items: [], page: 1, pageSize: 20, total: 0 };
        http.expectOne((r) => r.url === '/api/v1/tickets').flush(page);
        http.expectOne('/api/v1/triage/overview').flush(overview);
        http.expectOne('/api/v1/llm/allowance').flush(allowance);
        await fixture.whenStable();

        button(fixture.nativeElement, 'Engage autopilot').click();
        const call = http.expectOne('/api/v1/triage/autopilot');
        expect(call.request.body).toEqual({ minConfidence: 0.9 });
        call.flush({ ticketIds: [ticket.id] });
        TestBed.tick();
        http.expectOne((r) => r.url === '/api/v1/tickets').flush(page);
        http.expectOne('/api/v1/triage/overview').flush(overview);
        await fixture.whenStable();
    });

    describe('selecting tickets', () => {
        const rows = (count: number, from = 1) =>
            Array.from({ length: count }, (_, i) => ({
                ...ticket,
                id: `id-${from + i}`,
                number: from + i,
                subject: `Ticket ${from + i}`,
                customer: { id: ticket.customer.id, name: 'Asha Verma', plan: 'pro' },
                quote: null,
            }));

        async function open(left = allowance) {
            const fixture = TestBed.createComponent(TicketList);
            const page = fixture.nativeElement as HTMLElement;
            /** Answers the list request; the pages here are tiny stand-ins. */
            const answer = async (items: ReturnType<typeof rows>) => {
                // Lets the router finish changing the URL, which asks for the list.
                await new Promise((resolve) => setTimeout(resolve));
                TestBed.tick();
                http.expectOne((r) => r.url === '/api/v1/tickets').flush({
                    items,
                    page: 1,
                    pageSize: 20,
                    total: 60,
                });
                await fixture.whenStable();
            };
            const box = (name: string) =>
                page.querySelector<HTMLButtonElement>(`[aria-label="${name}"]`)!;
            const click = async (name: string) => {
                box(name).click();
                // A selection that has just started asks what is left.
                answerAllowance(left);
                await fixture.whenStable();
            };
            const picked = () =>
                [...page.querySelectorAll('li.picked .subject b')].map(text);
            const pager = () =>
                fixture.debugElement.query(By.directive(Pager))
                    .componentInstance as Pager;
            document.documentElement.dataset['motion'] = 'off';
            // The first load asks for the overview too, and waits for both.
            TestBed.tick();
            const first = answer(rows(3));
            http.expectOne('/api/v1/triage/overview').flush(overview);
            http.expectOne('/api/v1/llm/allowance').flush(left);
            await first;
            return { fixture, page, answer, box, click, picked, pager };
        }

        const ALL = 'Select all tickets on this page';

        function answerAllowance(left = allowance) {
            TestBed.tick();
            for (const request of http.match('/api/v1/llm/allowance')) {
                if (!request.cancelled) request.flush(left);
            }
        }

        afterEach(() => delete document.documentElement.dataset['motion']);

        it('selects every ticket on the page, and then none', async () => {
            const { page, box, click, picked } = await open();
            expect(box(ALL).getAttribute('aria-checked')).toBe('false');

            await click('Select Ticket 2');
            expect(box(ALL).getAttribute('aria-checked')).toBe('mixed');

            await click(ALL);
            expect(box(ALL).getAttribute('aria-checked')).toBe('true');
            expect(picked()).toHaveLength(3);
            expect(text(page)).toContain('3 selected');

            await click(ALL);
            expect(picked()).toHaveLength(0);
            expect(text(page)).not.toContain('selected');
        });

        it('keeps the selection when the page size grows', async () => {
            const { page, answer, box, click, picked, pager } = await open();
            await click(ALL);

            pager().sizeChange.emit(50);
            await answer(rows(5));

            expect(picked()).toEqual(['Ticket 1', 'Ticket 2', 'Ticket 3']);
            expect(text(page)).toContain('3 selected');
            expect(box(ALL).getAttribute('aria-checked')).toBe('mixed');
        });

        it('drops the tickets a smaller page no longer shows', async () => {
            const { page, answer, click, picked, pager } = await open();
            await click(ALL);

            pager().sizeChange.emit(10);
            await answer(rows(2));
            expect(picked()).toEqual(['Ticket 1', 'Ticket 2']);
            expect(text(page)).toContain('2 selected');

            // Growing again does not bring the dropped one back.
            pager().sizeChange.emit(20);
            await answer(rows(3));
            expect(text(page)).toContain('2 selected');
        });

        /** The reloads a write sets off; those cancelled on the way need no answer. */
        async function reload(fixture: { whenStable(): Promise<unknown> }) {
            respond();
            await fixture.whenStable();
        }

        /** Answers without waiting, for while a triage call is still open. */
        function respond() {
            TestBed.tick();
            for (const request of http.match((r) => r.method === 'GET')) {
                if (request.cancelled) continue;
                const answers: Record<string, object> = {
                    '/api/v1/tickets': {
                        items: rows(3),
                        page: 1,
                        pageSize: 20,
                        total: 60,
                    },
                    '/api/v1/llm/allowance': allowance,
                };
                request.flush(answers[request.request.url] ?? overview);
            }
            TestBed.tick();
        }

        const triageUrl = (n: number) => `/api/v1/tickets/id-${n}/triage`;
        const done = (n: number) => ({ ...triaged, id: `id-${n}` });

        it('clears the selection and shows each ticket as it is triaged', async () => {
            const { fixture, page, click, picked } = await open();
            await click(ALL);

            button(page, 'Triage with AI').click();
            TestBed.tick();
            expect(picked()).toHaveLength(0);
            expect(text(page)).toContain('AI triage: 0 of 3');

            // The next request goes out while this one's ticket lights up.
            http.expectOne(triageUrl(1)).flush(done(1));
            TestBed.tick();
            expect(text(page)).toContain('AI triage: 1 of 3');
            expect(page.querySelectorAll('li.zapped')).toHaveLength(1);
            expect(page.querySelector('li.zapped')!.textContent).toContain('Ticket 1');

            http.expectOne(triageUrl(2)).flush(done(2));
            http.expectOne(triageUrl(3)).flush(done(3));
            await reload(fixture);
            expect(text(page)).not.toContain('AI triage:');
        });

        it('says how far triage got and why it stopped', async () => {
            const { fixture, page, click } = await open();
            await click(ALL);

            button(page, 'Triage with AI').click();
            http.expectOne(triageUrl(1)).flush(done(1));
            http.expectOne(triageUrl(2)).flush(
                { code: 'rate_limited', message: 'Wait a minute.', requestId: 'r' },
                { status: 429, statusText: 'Too Many Requests' },
            );
            http.expectNone(triageUrl(3));
            await reload(fixture);

            expect(text(page)).toContain('Stopped: 1 of 3 triaged.');
            expect(text(page)).toContain('Wait a minute.');
            await click('Dismiss triage message');
            expect(text(page)).not.toContain('Stopped');
        });

        it('stops triage on request and keeps what was labelled', async () => {
            const { fixture, page, box, click } = await open();
            await click(ALL);
            button(page, 'Triage with AI').click();
            http.expectOne(triageUrl(1)).flush(done(1));
            TestBed.tick();
            const inFlight = http.expectOne(triageUrl(2));
            respond();

            vi.useFakeTimers();
            box('Stop AI triage').click();
            TestBed.tick();
            expect(inFlight.cancelled).toBe(true);
            http.expectNone(triageUrl(3));
            expect(text(page)).toContain('Stopped: 1 of 3 labelled.');
            expect(page.querySelectorAll('li.zapped')).toHaveLength(1);
            respond();

            // It looks again, for a call the server may have finished anyway.
            await vi.advanceTimersByTimeAsync(4000);
            TestBed.tick();
            const again = http.match((r) => r.method === 'GET');
            expect(again.map((r) => r.request.url).sort()).toEqual([
                '/api/v1/llm/allowance',
                '/api/v1/tickets',
                '/api/v1/triage/overview',
            ]);
            vi.useRealTimers();
            for (const request of again) {
                const url = request.request.url;
                request.flush(
                    url === '/api/v1/tickets'
                        ? { items: rows(3), page: 1, pageSize: 20, total: 60 }
                        : url === '/api/v1/llm/allowance'
                          ? allowance
                          : overview,
                );
            }
            await fixture.whenStable();
        });

        it('clears the selection on Approve', async () => {
            const { page, click, picked } = await open();
            await click(ALL);

            button(page, 'Approve').click();
            TestBed.tick();
            expect(picked()).toHaveLength(0);
            expect(page.querySelector('.bulk')).toBeNull();
        });

        it('selects cards on the team board', async () => {
            const { fixture, page, box, click } = await open();
            button(page, 'Team board').click();
            await fixture.whenStable();

            await click('Select Ticket 2');
            expect(box(ALL).getAttribute('aria-checked')).toBe('mixed');
            expect(page.querySelectorAll('.card.picked')).toHaveLength(1);

            await click(ALL);
            expect(page.querySelectorAll('.card.picked')).toHaveLength(3);
            expect(text(page)).toContain('3 selected');
        });

        it('selects no more tickets than one AI run can take', async () => {
            const two = { limit: 2, remaining: 2, retryAfterSeconds: 0 };
            const { page, box, click, picked } = await open(two);

            await click('Select the first 2 tickets');
            expect(picked()).toEqual(['Ticket 1', 'Ticket 2']);
            expect(text(page)).toContain('Up to 2 tickets at a time');
            expect(box('Select Ticket 3').getAttribute('aria-disabled')).toBe('true');

            await click('Select Ticket 3');
            expect(picked()).toHaveLength(2);

            await click('Select Ticket 1');
            await click('Select Ticket 3');
            expect(picked()).toEqual(['Ticket 2', 'Ticket 3']);
        });

        it('says when too few AI calls are left, and still lets Approve', async () => {
            const none = { limit: 10, remaining: 0, retryAfterSeconds: 45 };
            const { page, click } = await open(none);
            await click(ALL);

            expect(text(page)).toContain('No AI calls left. Try again in 45 seconds.');
            expect(button(page, 'Triage with AI').disabled).toBe(true);
            expect(button(page, 'Approve').disabled).toBe(false);
        });

        it('does not limit the selection when the allowance cannot load', async () => {
            const fixture = TestBed.createComponent(TicketList);
            const page = fixture.nativeElement as HTMLElement;
            TestBed.tick();
            http.expectOne((r) => r.url === '/api/v1/tickets').flush({
                items: rows(12),
                page: 1,
                pageSize: 20,
                total: 12,
            });
            http.expectOne('/api/v1/triage/overview').flush(overview);
            const failed = { status: 500, statusText: 'Server Error' };
            http.expectOne('/api/v1/llm/allowance').flush({}, failed);
            await fixture.whenStable();

            page.querySelector<HTMLElement>(`[aria-label="${ALL}"]`)!.click();
            // The selection has started, so it asks again, and fails again.
            TestBed.tick();
            http.expectOne('/api/v1/llm/allowance').flush({}, failed);
            await fixture.whenStable();
            expect(page.querySelectorAll('li.picked')).toHaveLength(12);
        });

        it('starts empty on another page', async () => {
            const { page, answer, click, pager } = await open();
            await click(ALL);

            pager().go.emit(2);
            await answer(rows(3, 4));
            expect(text(page)).not.toContain('selected');
        });
    });

    it('shows why the list could not load', async () => {
        const fixture = TestBed.createComponent(TicketList);
        TestBed.tick();
        http.expectOne((r) => r.url === '/api/v1/tickets').flush(
            { code: 'boom', message: 'Database is down', requestId: 'r' },
            { status: 500, statusText: 'Server Error' },
        );
        http.expectOne('/api/v1/triage/overview').flush(overview);
        http.expectOne('/api/v1/llm/allowance').flush(allowance);
        await fixture.whenStable();

        expect(text(fixture.nativeElement)).toContain('Database is down');
    });

    it('runs triage and shows the suggested labels', async () => {
        const fixture = TestBed.createComponent(TicketDetailPage);
        fixture.componentRef.setInput('id', ticket.id);
        TestBed.tick();
        http.expectOne(`/api/v1/tickets/${ticket.id}`).flush(ticket);
        await fixture.whenStable();
        const page = fixture.nativeElement as HTMLElement;
        expect(text(page)).toContain('The save button does nothing.');
        expect(text(page)).toContain('choose all four');

        button(page, 'Run AI triage').click();
        const call = http.expectOne(`/api/v1/tickets/${ticket.id}/triage`);
        expect(call.request.method).toBe('POST');
        call.flush(triaged);
        await fixture.whenStable();

        expect(text(page)).toContain('Comments cannot be saved.');
        expect(text(page)).toContain('confidence');
        expect(button(page, 'Run AI triage again').disabled).toBe(false);
    });

    it('resets a ticket only after a second tap', async () => {
        const fixture = TestBed.createComponent(TicketDetailPage);
        fixture.componentRef.setInput('id', ticket.id);
        TestBed.tick();
        http.expectOne(`/api/v1/tickets/${ticket.id}`).flush(triaged);
        await fixture.whenStable();
        const page = fixture.nativeElement as HTMLElement;
        document.documentElement.dataset['motion'] = 'off';

        button(page, 'Reset ticket').click();
        await fixture.whenStable();
        http.expectNone(`/api/v1/tickets/${ticket.id}/triage`);

        button(page, 'Tap again to reset').click();
        const call = http.expectOne(`/api/v1/tickets/${ticket.id}/triage`);
        expect(call.request.method).toBe('DELETE');
        call.flush(ticket);
        await fixture.whenStable();
        expect(text(page)).toContain('Not analysed yet.');
        delete document.documentElement.dataset['motion'];
    });

    it('saves a changed label as soon as it is picked', async () => {
        const fixture = TestBed.createComponent(TicketDetailPage);
        fixture.componentRef.setInput('id', ticket.id);
        TestBed.tick();
        http.expectOne(`/api/v1/tickets/${ticket.id}`).flush(triaged);
        await fixture.whenStable();

        const panel = fixture.debugElement.query(By.directive(TriagePanel));
        const dropdowns = panel.queryAll(By.directive(Dropdown));
        (dropdowns[1].componentInstance as Dropdown).pick.emit('low');

        const call = http.expectOne(`/api/v1/tickets/${ticket.id}/triage`);
        expect(call.request.method).toBe('PATCH');
        expect(call.request.body).toEqual({ priority: 'low' });
        call.flush(triaged);
    });

    it('explains a failed classification and reloads the ticket', async () => {
        const fixture = TestBed.createComponent(TicketDetailPage);
        fixture.componentRef.setInput('id', ticket.id);
        TestBed.tick();
        http.expectOne(`/api/v1/tickets/${ticket.id}`).flush(ticket);
        await fixture.whenStable();
        const page = fixture.nativeElement as HTMLElement;

        button(page, 'Run AI triage').click();
        http.expectOne(`/api/v1/tickets/${ticket.id}/triage`).flush(
            { code: 'llm_unavailable', message: 'Label it by hand.', requestId: 'r' },
            { status: 503, statusText: 'Unavailable' },
        );
        TestBed.tick();
        http.expectOne(`/api/v1/tickets/${ticket.id}`).flush({
            ...ticket,
            status: 'needs_manual',
        });
        await fixture.whenStable();

        expect(text(page)).toContain('Label it by hand.');
        expect(text(page)).toContain('Needs manual');
    });

    describe('reply drafting', () => {
        const DRAFT_ID = '55555555-5555-4555-8555-555555555555';
        const event = (data: object) =>
            new TextEncoder().encode(`data: ${JSON.stringify(data)}\n\n`);

        /** Answers the stream request and hands the test its other end. */
        function server() {
            const queue: { done: boolean; value?: Uint8Array }[] = [];
            let waiting: (() => void) | undefined;
            let signal: AbortSignal | undefined;
            const push = (chunk: (typeof queue)[number]) => {
                queue.push(chunk);
                waiting?.();
            };
            const read = async () => {
                while (!queue.length) {
                    await new Promise<void>((resolve) => (waiting = resolve));
                }
                return queue.shift()!;
            };
            vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
                signal = init.signal ?? undefined;
                return { ok: true, status: 200, body: { getReader: () => ({ read }) } };
            });
            return {
                send: (data: object) => push({ done: false, value: event(data) }),
                close: () => push({ done: true }),
                aborted: () => signal?.aborted,
            };
        }

        const settle = () => new Promise((resolve) => setTimeout(resolve));

        async function open() {
            const fixture = TestBed.createComponent(DraftPanel);
            fixture.componentRef.setInput('ticket', triaged);
            fixture.componentInstance.changed.subscribe((next) =>
                fixture.componentRef.setInput('ticket', next),
            );
            await fixture.whenStable();
            return { fixture, page: fixture.nativeElement as HTMLElement };
        }

        const show = async (fixture: { whenStable(): Promise<unknown> }) => {
            await settle();
            await fixture.whenStable();
        };

        const editorOf = (fixture: { debugElement: DebugElement }) =>
            (
                fixture.debugElement.query(By.directive(RichEditor))
                    .componentInstance as RichEditor
            ).editor!;

        afterEach(() => vi.unstubAllGlobals());

        it('streams a draft, then sends an edit for review', async () => {
            const stream = server();
            const { fixture, page } = await open();

            button(page, 'Draft a reply').click();
            stream.send({ type: 'start', draftId: DRAFT_ID, model: 'openai/gpt-x' });
            stream.send({ type: 'token', text: 'Hi Asha' });
            await show(fixture);
            expect(text(page)).toContain('Hi Asha');
            expect(text(page)).toContain('Writing with gpt-x');

            stream.send({
                type: 'done',
                latencyMs: 1,
                inputTokens: 1,
                outputTokens: 1,
            });
            stream.close();
            await show(fixture);
            const editor = editorOf(fixture);
            expect(editor.getText()).toBe('Hi Asha');
            expect(button(page, 'Send reply')).toBeTruthy();

            editor.commands.insertContentAt(
                editor.state.doc.content.size - 1,
                ', fixed.',
            );
            await fixture.whenStable();
            button(page, 'Send edited reply').click();
            const call = http.expectOne(`/api/v1/drafts/${DRAFT_ID}/review`);
            expect(call.request.body).toMatchObject({
                action: 'edit',
                finalBody: 'Hi Asha, fixed.',
                finalDoc: { type: 'doc' },
            });
            call.flush({ ...triaged, status: 'resolved' });
            await fixture.whenStable();
            expect(text(page)).toContain('This ticket is resolved');
        });

        it('stops on request and keeps what had arrived', async () => {
            const stream = server();
            const { fixture, page } = await open();

            button(page, 'Draft a reply').click();
            stream.send({ type: 'start', draftId: DRAFT_ID, model: 'm' });
            stream.send({ type: 'token', text: 'Half a' });
            await show(fixture);
            button(page, 'Stop').click();
            await fixture.whenStable();

            expect(stream.aborted()).toBe(true);
            expect(editorOf(fixture).getText()).toBe('Half a');
            expect(text(page)).toContain('This draft is incomplete');
        });

        it('explains why no draft could be written', async () => {
            const stream = server();
            const { fixture, page } = await open();

            button(page, 'Draft a reply').click();
            stream.send({ type: 'error', code: 'llm_daily_cap', retryable: false });
            stream.close();
            await show(fixture);

            expect(text(page)).toContain('daily AI limit');
            expect(button(page, 'Draft a reply')).toBeTruthy();
        });
    });
});
