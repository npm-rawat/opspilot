import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
    linkedSignal,
    output,
} from '@angular/core';
import { Segmented } from '@opspilot/shared/ui';
import type { TicketDetail } from '@opspilot/triage/contracts';
import { age } from '../data/time';
import { ticketHistory } from '../data/ticket-history';
import { DraftPanel } from './draft-panel';
import { RichEditor } from './rich-editor';

/** "Demo Agent" reads as "DA". */
const initials = (name: string) =>
    name
        .split(/\s+/)
        .slice(0, 2)
        .map((word) => word.charAt(0).toUpperCase())
        .join('');

type Tab = 'history' | 'replies';

/** What happened to a ticket, and the replies on it, one tab each. */
@Component({
    selector: 'ops-ticket-activity',
    imports: [Segmented, DraftPanel, RichEditor],
    templateUrl: './ticket-activity.html',
    styleUrl: './ticket-activity.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TicketActivity {
    readonly ticket = input.required<TicketDetail>();
    /** The ticket as the server returned it after a change. */
    readonly changed = output<TicketDetail>();
    /** What is shown no longer matches the server. */
    readonly stale = output<void>();

    protected readonly history = computed(() => ticketHistory(this.ticket()));
    protected readonly replies = computed(() =>
        this.ticket()
            .messages.filter((message) => message.author === 'agent')
            .map((message) => {
                const name = message.authorName ?? 'Support agent';
                return {
                    ...message,
                    name,
                    initials: initials(name),
                    age: age(message.createdAt),
                    at: new Date(message.createdAt).toLocaleString(),
                };
            }),
    );
    protected readonly tabs = computed(() => {
        const count = this.replies().length;
        return [
            { value: 'history', text: 'History' },
            { value: 'replies', text: count ? `Replies (${count})` : 'Replies' },
        ];
    });

    private readonly id = computed(() => this.ticket().id);
    /** Every ticket opens on its history. */
    protected readonly tab = linkedSignal<string, Tab>({
        source: this.id,
        computation: () => 'history',
    });

    protected show(tab: string): void {
        this.tab.set(tab as Tab);
    }
}
