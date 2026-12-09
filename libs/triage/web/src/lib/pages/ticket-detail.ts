import { DatePipe } from '@angular/common';
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    input,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { errorMessage } from '@opspilot/shared/ui';
import { TriagePanel } from '../components/triage-panel';
import { labelText } from '../data/labels';
import { TicketsApi } from '../data/tickets-api';

@Component({
    selector: 'ops-ticket-detail',
    imports: [
        DatePipe,
        RouterLink,
        MatButtonModule,
        MatIconModule,
        MatProgressBarModule,
        TriagePanel,
    ],
    templateUrl: './ticket-detail.html',
    styleUrl: './ticket-detail.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TicketDetailPage {
    private readonly api = inject(TicketsApi);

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
    protected readonly labelText = labelText;
}
