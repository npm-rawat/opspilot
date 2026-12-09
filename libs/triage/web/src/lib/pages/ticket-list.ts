import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, type PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { errorMessage } from '@opspilot/shared/ui';
import { TicketListQuery } from '@opspilot/triage/contracts';
import { LABEL_FIELDS, labelText, STATUS_OPTIONS, valueText } from '../data/labels';
import { TicketsApi } from '../data/tickets-api';

const SORT_OPTIONS = [
    { value: '-createdAt', text: 'Newest first' },
    { value: 'createdAt', text: 'Oldest first' },
    { value: '-priority', text: 'Highest priority' },
    { value: 'priority', text: 'Lowest priority' },
];

@Component({
    selector: 'ops-ticket-list',
    imports: [
        DatePipe,
        RouterLink,
        MatButtonModule,
        MatFormFieldModule,
        MatInputModule,
        MatPaginatorModule,
        MatProgressBarModule,
        MatSelectModule,
    ],
    templateUrl: './ticket-list.html',
    styleUrl: './ticket-list.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TicketList {
    private readonly api = inject(TicketsApi);
    private readonly router = inject(Router);
    private readonly route = inject(ActivatedRoute);
    private readonly params = toSignal(this.route.queryParams, {
        initialValue: this.route.snapshot.queryParams,
    });

    /** The URL holds the filters, so a view can be bookmarked and survives reload. */
    protected readonly query = computed(() => {
        const parsed = TicketListQuery.safeParse(this.params());
        return parsed.success ? parsed.data : TicketListQuery.parse({});
    });
    protected readonly tickets = rxResource({
        params: () => this.query(),
        stream: ({ params }) => this.api.list(params),
    });
    protected readonly error = computed(() => {
        const error = this.tickets.error();
        // The resource wraps an HTTP error, which is not an `Error` instance.
        return error ? errorMessage(error.cause ?? error) : '';
    });

    protected readonly filters = [
        { key: 'status' as const, name: 'Status', options: STATUS_OPTIONS },
        ...LABEL_FIELDS.filter((field) => field.key !== 'sentiment'),
    ];
    protected readonly sortOptions = SORT_OPTIONS;
    protected readonly labelText = labelText;
    protected readonly valueText = valueText;
    protected readonly filtered = computed(() => {
        const { status, category, priority, team, q } = this.query();
        return Boolean(status || category || priority || team || q);
    });

    /** Changing a filter goes back to the first page. */
    protected apply(key: string, value: string): void {
        this.navigate({ [key]: value || null, page: null });
    }

    protected turnPage({ pageIndex }: PageEvent): void {
        this.navigate({ page: pageIndex ? pageIndex + 1 : null });
    }

    protected clear(): void {
        void this.router.navigate([], { relativeTo: this.route, queryParams: {} });
    }

    private navigate(queryParams: Record<string, string | number | null>): void {
        void this.router.navigate([], {
            relativeTo: this.route,
            queryParams,
            queryParamsHandling: 'merge',
        });
    }
}
