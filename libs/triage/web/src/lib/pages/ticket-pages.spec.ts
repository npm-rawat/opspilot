import { Dropdown } from '@opspilot/shared/ui/dropdown';
import { provideHttpClient } from '@angular/common/http';
import {
    HttpTestingController,
    provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import type { TicketDetail, TriageOverview } from '@opspilot/triage/contracts';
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

    it('shows why the list could not load', async () => {
        const fixture = TestBed.createComponent(TicketList);
        TestBed.tick();
        http.expectOne((r) => r.url === '/api/v1/tickets').flush(
            { code: 'boom', message: 'Database is down', requestId: 'r' },
            { status: 500, statusText: 'Server Error' },
        );
        http.expectOne('/api/v1/triage/overview').flush(overview);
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
});
