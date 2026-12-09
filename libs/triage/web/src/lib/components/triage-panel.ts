import { PercentPipe } from '@angular/common';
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
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { errorMessage } from '@opspilot/shared/ui';
import type { TicketDetail, TriageCorrection } from '@opspilot/triage/contracts';
import type { Observable } from 'rxjs';
import { LABEL_FIELDS, type LabelKey, valueText } from '../data/labels';
import { TicketsApi } from '../data/tickets-api';

type Choices = Partial<Record<LabelKey, string>>;

/** Shows a ticket's labels, asks the model for them and lets an agent correct them. */
@Component({
    selector: 'ops-triage-panel',
    imports: [
        PercentPipe,
        MatButtonModule,
        MatFormFieldModule,
        MatProgressBarModule,
        MatSelectModule,
    ],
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
    protected readonly busy = signal<'classify' | 'save' | null>(null);
    protected readonly error = signal('');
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

    protected readonly correction = computed(() => {
        const saved: Choices = this.ticket().triage ?? {};
        return Object.fromEntries(
            Object.entries(this.choices()).filter(
                ([key, value]) => saved[key as LabelKey] !== value,
            ),
        ) as TriageCorrection;
    });

    /** A ticket without triage needs all four labels. */
    protected readonly canSave = computed(() => {
        const changes = Object.keys(this.correction()).length;
        return this.ticket().triage ? changes > 0 : changes === LABEL_FIELDS.length;
    });

    protected readonly overrides = computed(() => {
        const overrides = this.ticket().triage?.overrides ?? {};
        return LABEL_FIELDS.flatMap(({ key, name }) => {
            const change = overrides[key];
            return change
                ? [
                      `${name}: ${valueText(key, change.from)} → ${valueText(key, change.to)}`,
                  ]
                : [];
        });
    });

    protected choose(key: LabelKey, value: string): void {
        this.choices.update((choices) => ({ ...choices, [key]: value }));
    }

    protected classify(): void {
        this.run('classify', this.api.classify(this.ticket().id));
    }

    protected save(): void {
        this.run('save', this.api.correct(this.ticket().id, this.correction()));
    }

    private run(action: 'classify' | 'save', request: Observable<TicketDetail>): void {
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
