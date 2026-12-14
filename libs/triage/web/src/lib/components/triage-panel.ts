import {
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    inject,
    input,
    linkedSignal,
    output,
    signal,
} from '@angular/core';
import { errorMessage, Icon } from '@opspilot/shared/ui';
import { Dropdown } from '@opspilot/shared/ui/dropdown';
import type { TicketDetail, TriageCorrection } from '@opspilot/triage/contracts';
import { delay, type Observable, switchMap } from 'rxjs';
import { LABEL_FIELDS, type LabelKey, valueText } from '../data/labels';
import { TicketsApi } from '../data/tickets-api';
import { age } from '../data/time';

/** What the page animates: an AI run, or a reset on its way through. */
export type Analysis = 'running' | 'done' | 'failed' | 'clearing' | 'cleared';

/** Long enough to see the old values leave. */
const CLEAR_MS = 450;

type Choices = Partial<Record<LabelKey, string>>;
type Action = 'classify' | 'save' | 'approve' | 'reset';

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
    private readonly timers = new Set<ReturnType<typeof setTimeout>>();

    readonly ticket = input.required<TicketDetail>();
    /** The ticket as the server returned it after a change. */
    readonly changed = output<TicketDetail>();
    /** A failed classification can change the ticket's status. */
    readonly stale = output<void>();
    /** The model has started reading the ticket, has answered, or has failed. */
    readonly analysis = output<Analysis>();

    protected readonly fields = LABEL_FIELDS;
    protected readonly busy = signal<Action | null>(null);
    /** Fields that just took a value, so they can show it landing. */
    protected readonly landed = signal<ReadonlySet<LabelKey>>(new Set());
    /** True after a first tap on Reset, which a second one confirms. */
    protected readonly confirming = signal(false);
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

    constructor() {
        inject(DestroyRef).onDestroy(() => this.timers.forEach(clearTimeout));
    }

    /**
     * A change is saved as soon as it is picked. A ticket without triage needs all
     * four labels, so it is saved when the last one is chosen.
     */
    protected choose(key: LabelKey, value: string): void {
        if (this.choices()[key] === value) return;
        this.choices.update((choices) => ({ ...choices, [key]: value }));
        this.land([key]);
        const labelled = this.ticket().triage !== null;
        if (!labelled && Object.keys(this.choices()).length < LABEL_FIELDS.length) return;
        const correction = (
            labelled ? { [key]: value } : this.choices()
        ) as TriageCorrection;
        this.run('save', this.api.correct(this.ticket().id, correction));
    }

    protected classify(): void {
        this.analysis.emit('running');
        this.run('classify', this.api.classify(this.ticket().id));
    }

    protected approve(): void {
        this.run('approve', this.api.approve(this.ticket().id));
    }

    protected revertApproval(): void {
        const { id } = this.ticket();
        this.run(
            'approve',
            this.api.undoApprovals([id]).pipe(switchMap(() => this.api.detail(id))),
        );
    }

    /** Losing labels takes two taps. */
    protected reset(): void {
        if (!this.confirming()) {
            this.confirming.set(true);
            this.later(() => this.confirming.set(false), 4000);
            return;
        }
        this.confirming.set(false);
        this.analysis.emit('clearing');
        const request = this.api.reset(this.ticket().id);
        const moving = document.documentElement.dataset['motion'] !== 'off';
        this.run('reset', moving ? request.pipe(delay(CLEAR_MS)) : request);
    }

    private land(keys: readonly LabelKey[]): void {
        this.landed.set(new Set(keys));
        this.later(() => this.landed.set(new Set()), 1200);
    }

    private later(run: () => void, ms: number): void {
        const timer = setTimeout(() => {
            this.timers.delete(timer);
            run();
        }, ms);
        this.timers.add(timer);
    }

    private run(action: Action, request: Observable<TicketDetail>): void {
        this.busy.set(action);
        this.error.set('');
        this.confirming.set(false);
        request.subscribe({
            next: (ticket) => {
                this.busy.set(null);
                this.changed.emit(ticket);
                if (action === 'classify') {
                    this.land(LABEL_FIELDS.map((field) => field.key));
                    this.analysis.emit('done');
                } else if (action === 'reset') {
                    this.land(LABEL_FIELDS.map((field) => field.key));
                    this.analysis.emit('cleared');
                }
            },
            error: (error: unknown) => {
                this.busy.set(null);
                this.error.set(errorMessage(error));
                if (action === 'classify') {
                    this.analysis.emit('failed');
                    this.stale.emit();
                } else if (action === 'reset') {
                    this.analysis.emit('failed');
                }
            },
        });
    }
}
