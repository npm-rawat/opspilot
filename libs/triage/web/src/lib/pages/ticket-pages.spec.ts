import { provideHttpClient } from '@angular/common/http';
import {
    HttpTestingController,
    provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { TicketDetail } from '@opspilot/triage/contracts';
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
        createdAt: '2026-12-01T10:01:00.000Z',
    },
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
                },
            ],
            page: 1,
            pageSize: 20,
            total: 1,
        });
        await fixture.whenStable();

        expect(text(fixture.nativeElement)).toContain('Cannot save comments');
        expect(text(fixture.nativeElement)).toContain('Engineering');
    });

    it('shows why the list could not load', async () => {
        const fixture = TestBed.createComponent(TicketList);
        TestBed.tick();
        http.expectOne((r) => r.url === '/api/v1/tickets').flush(
            { code: 'boom', message: 'Database is down', requestId: 'r' },
            { status: 500, statusText: 'Server Error' },
        );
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
        expect(button(page, 'Save labels').disabled).toBe(true);

        button(page, 'Run AI triage').click();
        const call = http.expectOne(`/api/v1/tickets/${ticket.id}/triage`);
        expect(call.request.method).toBe('POST');
        call.flush(triaged);
        await fixture.whenStable();

        expect(text(page)).toContain('Comments cannot be saved.');
        expect(text(page)).toContain('confidence');
        expect(button(page, 'Run AI triage again').disabled).toBe(false);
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
