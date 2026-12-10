import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { Priority } from '@opspilot/triage/contracts';
import { labelText } from '../data/labels';

/** The colour is the priority; the ring fills with the model's confidence. */
@Component({
    selector: 'ops-confidence-ring',
    template: `<b aria-hidden="true">{{ text() }}</b>`,
    styles: `
        :host {
            position: relative;
            display: grid;
            place-items: center;
            flex: none;
            width: 40px;
            height: 40px;
            border-radius: 50%;
            background: conic-gradient(
                var(--c) calc(var(--level) * 1%),
                var(--ops-soft) 0
            );
            font-size: 12px;
        }

        :host::before {
            content: '';
            position: absolute;
            inset: 4px;
            border-radius: 50%;
            background: var(--ops-panel);
        }

        :host(.none) {
            background: none;
            border: 2px dashed var(--ops-muted);
            box-sizing: border-box;
        }

        :host(.none)::before {
            content: none;
        }

        b {
            position: relative;
        }
    `,
    host: {
        role: 'img',
        '[class]': "priority() ? 'p-' + priority() : 'none'",
        '[style.--level]': 'level()',
        '[attr.aria-label]': 'label()',
    },
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfidenceRing {
    readonly priority = input<Priority | null>(null);
    readonly confidence = input<number | null>(null);

    protected readonly level = computed(() => {
        if (!this.priority()) return 0;
        return Math.round((this.confidence() ?? 1) * 100);
    });
    protected readonly text = computed(() => {
        if (!this.priority()) return '?';
        return this.confidence() === null ? '✎' : String(this.level());
    });
    protected readonly label = computed(() => {
        const priority = this.priority();
        if (!priority) return 'Not labelled yet';
        const sure =
            this.confidence() === null ? 'labelled by hand' : `AI ${this.level()}% sure`;
        return `${labelText(priority)} priority, ${sure}`;
    });
}
