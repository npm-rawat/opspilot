import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    input,
    linkedSignal,
    signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { errorMessage, Icon } from '@opspilot/shared/ui';
import { PRIORITY_RUBRIC, quoteFor, type TicketDetail } from '@opspilot/triage/contracts';
import { ConfidenceRing } from '../components/confidence-ring';
import { Skeleton } from '../components/skeleton';
import { type Analysis, TriagePanel } from '../components/triage-panel';
import { TypedText } from '../components/typed-text';
import { labelText } from '../data/labels';
import { TicketsApi } from '../data/tickets-api';
import { age } from '../data/time';

/** The messages, with the telling words of the first one marked once triaged. */
function conversation(ticket: TicketDetail) {
    const first = ticket.messages.find((m) => m.author === 'customer');
    return ticket.messages.map((message) => {
        const quote =
            message === first &&
            ticket.triage &&
            quoteFor(message.body, ticket.triage.highlight);
        const at = quote && quote.mark ? message.body.indexOf(quote.mark) : -1;
        const mark = at < 0 || !quote ? '' : quote.mark;
        return {
            ...message,
            before: mark ? message.body.slice(0, at) : message.body,
            mark,
            after: mark ? message.body.slice(at + mark.length) : '',
        };
    });
}

@Component({
    selector: 'ops-ticket-detail',
    imports: [RouterLink, Skeleton, Icon, ConfidenceRing, TriagePanel, TypedText],
    templateUrl: './ticket-detail.html',
    styleUrl: './ticket-detail.scss',
    host: {
        '(document:keydown.escape)': 'escape($event)',
        '[class.closing]': 'closing()',
    },
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TicketDetailPage {
    private readonly api = inject(TicketsApi);
    private readonly router = inject(Router);
    private readonly route = inject(ActivatedRoute);

    /** Bound from the route. */
    readonly id = input.required<string>();

    protected readonly ticket = rxResource({
        params: () => this.id(),
        stream: ({ params }) => this.api.detail(params),
    });
    protected readonly error = computed(() => {
        const error = this.ticket.error();
        return error ? errorMessage(error.cause ?? error) : '';
    });
    protected readonly messages = computed(() =>
        this.ticket.hasValue() ? conversation(this.ticket.value()) : [],
    );
    protected readonly labelText = labelText;
    protected readonly age = age;
    protected readonly rubric = PRIORITY_RUBRIC;
    protected readonly closing = signal(false);
    /** Where the latest AI run is; another ticket starts from rest. */
    protected readonly analysis = linkedSignal<string, Analysis | null>({
        source: this.id,
        computation: () => null,
    });

    /** Called by the route before leaving, so every way of closing slides out. */
    leave(): boolean | Promise<boolean> {
        const still = document.documentElement.dataset['motion'] === 'off';
        if (still) return true;
        this.closing.set(true);
        return new Promise((done) => setTimeout(done, 220, true));
    }

    protected escape(event: Event): void {
        if (!event.defaultPrevented) this.close();
    }

    private close(): void {
        void this.router.navigate(['../..'], {
            relativeTo: this.route,
            queryParamsHandling: 'preserve',
        });
    }
}
