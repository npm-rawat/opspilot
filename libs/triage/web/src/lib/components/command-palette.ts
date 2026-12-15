import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatDialogRef } from '@angular/material/dialog';
import { Icon, type IconName } from '@opspilot/shared/ui';
import { TicketListQuery, ticketKey, ticketNumber } from '@opspilot/triage/contracts';
import { of } from 'rxjs';
import { TicketsApi } from '../data/tickets-api';

type Action =
    | 'board'
    | 'list'
    | 'theme'
    | 'engage'
    | 'label'
    | 'tour'
    | 'settings'
    | 'dashboard';

export type Command =
    | { action: Action }
    | { action: 'open'; ticketId: string }
    | { action: 'filter'; q: string };

const ACTIONS: readonly { action: Action; icon: IconName; name: string }[] = [
    { action: 'engage', icon: 'plane', name: 'Engage autopilot' },
    { action: 'label', icon: 'spark', name: 'Triage the newest unlabelled tickets' },
    { action: 'board', icon: 'board', name: 'Open team board' },
    { action: 'list', icon: 'list', name: 'Show ticket list' },
    { action: 'dashboard', icon: 'chart', name: 'Open dashboard' },
    { action: 'theme', icon: 'moon', name: 'Switch light or dark' },
    { action: 'tour', icon: 'help', name: 'Take the tour' },
    { action: 'settings', icon: 'gear', name: 'Open settings' },
];

/** Ctrl K: run an action or jump to a ticket by its subject. Enter runs the first. */
@Component({
    selector: 'ops-command-palette',
    imports: [Icon],
    template: `
        <input
            type="search"
            maxlength="100"
            placeholder="Search by ID (OPS-12) or subject, or type a command…"
            aria-label="Search tickets or type a command"
            cdkFocusInitial
            #box
            (input)="term.set(box.value.trim())"
            (keydown.enter)="first(results)"
        />
        <div class="results" #results>
            @if (actions().length) {
                <h5>Actions</h5>
                @for (item of actions(); track item.action) {
                    <button type="button" (click)="ref.close({ action: item.action })">
                        <ops-icon [name]="item.icon" />
                        {{ item.name }}
                    </button>
                }
            }
            @if (searchable()) {
                <h5>Tickets</h5>
                @if (found.hasValue()) {
                    @for (ticket of found.value()?.items; track ticket.id) {
                        <button
                            type="button"
                            (click)="ref.close({ action: 'open', ticketId: ticket.id })"
                        >
                            <b>{{ ticketKey(ticket.number) }}</b>
                            <span class="ops-muted">{{ ticket.customer.name }}</span>
                            {{ ticket.subject }}
                        </button>
                    }
                }
                <button
                    type="button"
                    (click)="ref.close({ action: 'filter', q: term() })"
                >
                    <ops-icon name="search" />
                    Show every ticket matching “{{ term() }}”
                </button>
            }
        </div>
    `,
    styles: `
        :host {
            display: block;
        }

        input {
            box-sizing: border-box;
            width: 100%;
            padding: 16px 20px;
            border: 0;
            border-bottom: 1px solid var(--ops-line);
            outline: 0;
            background: none;
            color: inherit;
            font-size: 16px;
        }

        .results {
            max-height: 50vh;
            overflow: auto;
            padding: 0 6px 8px;
        }

        h5 {
            margin: 0;
            padding: 10px 14px 4px;
            color: var(--ops-muted);
            font-size: 11px;
            text-transform: uppercase;
        }

        button {
            display: flex;
            align-items: center;
            gap: 11px;
            width: 100%;
            padding: 9px 14px;
            border: 0;
            border-radius: var(--ops-radius);
            background: none;
            color: inherit;
            font-size: 14px;
            text-align: left;
            cursor: pointer;
        }

        button b {
            white-space: nowrap;
        }

        button:hover,
        button:focus-visible,
        h5:first-child + button {
            background: var(--ops-tint);
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CommandPalette {
    private readonly api = inject(TicketsApi);
    protected readonly ref = inject<MatDialogRef<CommandPalette, Command>>(MatDialogRef);

    protected readonly term = signal('');
    protected readonly ticketKey = ticketKey;
    /** One digit is enough when it is a ticket number. */
    protected readonly searchable = computed(
        () => this.term().length >= 2 || ticketNumber(this.term()) !== null,
    );
    protected readonly actions = computed(() => {
        const term = this.term().toLowerCase();
        return ACTIONS.filter((a) => a.name.toLowerCase().includes(term));
    });
    protected readonly found = rxResource({
        params: () => this.term(),
        stream: ({ params }) =>
            params.length < 2 && ticketNumber(params) === null
                ? of(null)
                : this.api.list(TicketListQuery.parse({ q: params, pageSize: 5 })),
    });

    protected first(results: HTMLElement): void {
        results.querySelector('button')?.click();
    }
}
