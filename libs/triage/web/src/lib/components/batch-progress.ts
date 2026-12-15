import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Icon } from '@opspilot/shared/ui';

export interface Batch {
    done: number;
    total: number;
    /** Why it stopped early. */
    error?: string;
    /** The person stopped it. */
    stopped?: boolean;
}

/** How far a bulk AI triage has got, with a way to stop it. */
@Component({
    selector: 'ops-batch-progress',
    imports: [Icon],
    template: `
        @let b = batch();
        <div class="batch ops-glass">
            <p role="status">
                @if (b.error) {
                    <b>Stopped: {{ b.done }} of {{ b.total }} triaged.</b>
                    {{ b.error }}
                } @else if (b.stopped) {
                    <b>Stopped: {{ b.done }} of {{ b.total }} labelled.</b>
                } @else {
                    <b>AI triage: {{ b.done }} of {{ b.total }}</b>
                }
            </p>
            @if (b.error || b.stopped) {
                <button
                    type="button"
                    class="ops-btn"
                    aria-label="Dismiss triage message"
                    (click)="dismissed.emit()"
                >
                    <ops-icon name="close" />
                </button>
            } @else {
                <button
                    type="button"
                    class="ops-btn"
                    aria-label="Stop AI triage"
                    title="Stop AI triage"
                    (click)="stopped.emit()"
                >
                    <ops-icon name="stop" />
                </button>
            }
            <progress
                aria-label="AI triage progress"
                [value]="b.done"
                [max]="b.total"
            ></progress>
        </div>
    `,
    styles: `
        .batch {
            display: grid;
            grid-template-columns: minmax(0, 1fr) auto;
            align-items: center;
            gap: 8px 10px;
            box-sizing: border-box;
            width: min(380px, calc(100vw - 24px));
            padding: 12px 16px;
            border-radius: var(--ops-radius);
            background: var(--ops-panel);
            font-size: 14px;
        }

        p {
            margin: 0;
        }

        progress {
            grid-column: 1 / -1;
            width: 100%;
            height: 6px;
            border: 0;
            border-radius: 6px;
            overflow: hidden;
            appearance: none;
            background: var(--ops-soft);
        }

        progress::-webkit-progress-bar {
            background: var(--ops-soft);
        }

        progress::-webkit-progress-value {
            background: var(--ops-accent);
            transition: width 0.3s var(--ops-ios);
        }

        progress::-moz-progress-bar {
            background: var(--ops-accent);
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BatchProgress {
    readonly batch = input.required<Batch>();
    readonly dismissed = output<void>();
    readonly stopped = output<void>();
}
