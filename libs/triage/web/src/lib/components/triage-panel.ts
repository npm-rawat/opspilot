import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    input,
    linkedSignal,
    output,
    signal,
} from '@angular/core';
import { errorMessage, Icon } from '@opspilot/shared/ui';
import { Dropdown } from '@opspilot/shared/ui/dropdown';
import type { TicketDetail, TriageCorrection } from '@opspilot/triage/contracts';
import type { Observable } from 'rxjs';
import { LABEL_FIELDS, type LabelKey, valueText } from '../data/labels';
import { TicketsApi } from '../data/tickets-api';
import { age } from '../data/time';

type Choices = Partial<Record<LabelKey, string>>;

/** What has happened to a ticket, oldest first. */
function history({ createdAt, triage }: TicketDetail): string[] {
    const lines = [`Received ${age(createdAt)} ago`];
    if (!triage) return lines;
    lines.push(
        triage.confidence === null
            ? 'Labelled without the AI'
            : `AI labelled it with ${Math.round(triage.confidence * 100)}% confidence`,
    );
    for (const { key, name } of LABEL_FIELDS) {
        const change = triage.overrides?.[key];
        if (change) {
            lines.push(
                `Agent changed ${name.toLowerCase()}: ${valueText(key, change.from)} → ${valueText(key, change.to)}`,
            );
        }
    }
    if (triage.approvedBy) {
        lines.push(
            `Approved by ${triage.approvedBy === 'autopilot' ? 'autopilot' : 'an agent'}`,
        );
    }
    return lines;
}

/** Asks the model for labels, lets an agent correct or approve them. */
@Component({
    selector: 'ops-triage-panel',
    imports: [Icon, Dropdown],
    templateUrl: './triage-panel.html',
    styleUrl: './triage-panel.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TriagePanel {
    private readonly api = inject(TicketsApi);

    readonly ticket = input.required<TicketDetail>();
    /** The ticket as the server returned it after a change. */
    readonly changed = output<TicketDetail>();
    /** A failed classification can change the ticket's status. */
    readonly stale = output<void>();

    protected readonly fields = LABEL_FIELDS;
    protected readonly busy = signal<'classify' | 'save' | 'approve' | null>(null);
    protected readonly error = signal('');
    protected readonly history = computed(() => history(this.ticket()));
    /** What the form shows: the saved labels until the agent picks something else. */
    protected readonly choices = linkedSignal<Choices>(() => {
        const triage = this.ticket().triage;
        return triage
            ? {
                  category: triage.category,
                  priority: triage.priority,
                  sentiment: triage.sentiment,
                  team: triage.team,
              }
            : {};
    });

    /**
     * A change is saved as soon as it is picked. A ticket without triage needs all
     * four labels, so it is saved when the last one is chosen.
     */
    protected choose(key: LabelKey, value: string): void {
        if (this.choices()[key] === value) return;
        this.choices.update((choices) => ({ ...choices, [key]: value }));
        const labelled = this.ticket().triage !== null;
        if (!labelled && Object.keys(this.choices()).length < LABEL_FIELDS.length) return;
        const correction = (
            labelled ? { [key]: value } : this.choices()
        ) as TriageCorrection;
        this.run('save', this.api.correct(this.ticket().id, correction));
    }

    protected classify(): void {
        this.run('classify', this.api.classify(this.ticket().id));
    }

    protected approve(): void {
        this.run('approve', this.api.approve(this.ticket().id));
    }

    private run(
        action: 'classify' | 'save' | 'approve',
        request: Observable<TicketDetail>,
    ): void {
        this.busy.set(action);
        this.error.set('');
        request.subscribe({
            next: (ticket) => {
                this.busy.set(null);
                this.changed.emit(ticket);
            },
            error: (error: unknown) => {
                this.busy.set(null);
                this.error.set(errorMessage(error));
                if (action === 'classify') this.stale.emit();
            },
        });
    }
}
