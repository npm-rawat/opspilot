import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
    model,
    output,
} from '@angular/core';
import { Icon } from '@opspilot/shared/ui';
import type { TriageOverview } from '@opspilot/triage/contracts';

/** Sets how sure the model must be before its labels are approved without a person. */
@Component({
    selector: 'ops-autopilot-card',
    imports: [Icon],
    template: `
        <h3>Autopilot</h3>
        <div class="row">
            <button
                type="button"
                class="dial"
                [style.--p]="done()"
                [attr.aria-pressed]="mineOnly()"
                [attr.aria-label]="
                    overview().needsYou + ' tickets need you. Show only these'
                "
                (click)="toggleMine.emit()"
            >
                <span>
                    <b>{{ overview().needsYou }}</b>
                    <small>need you</small>
                </span>
            </button>
            <div class="settings">
                <label for="ops-limit">
                    Approve on its own when AI is <b>{{ limit() }}%</b> sure
                </label>
                <input
                    id="ops-limit"
                    type="range"
                    min="80"
                    max="99"
                    [value]="limit()"
                    (input)="limit.set(+slider.value)"
                    #slider
                />
                <p class="ops-muted">{{ forecast() }}</p>
                <button
                    type="button"
                    class="ops-btn primary"
                    [disabled]="busy() || !eligible()"
                    (click)="engage.emit()"
                >
                    <ops-icon name="plane" />
                    Engage autopilot
                </button>
            </div>
        </div>
    `,
    styles: `
        .row {
            display: flex;
            align-items: center;
            gap: 16px;
            margin-top: 10px;
        }

        h3 {
            margin: 0;
            color: var(--ops-muted);
            font-size: 14px;
            font-weight: 600;
        }

        .dial {
            position: relative;
            flex: none;
            width: 108px;
            height: 108px;
            padding: 0;
            border: 0;
            border-radius: 50%;
            background: conic-gradient(
                var(--ops-accent) calc(var(--p) * 1%),
                var(--ops-soft) 0
            );
            color: inherit;
            cursor: pointer;
            transition: transform 0.22s var(--ops-spring);
        }

        .dial:hover {
            transform: scale(1.04);
        }

        .dial[aria-pressed='true'] {
            box-shadow: 0 0 0 3px var(--ops-accent);
        }

        .dial span {
            position: absolute;
            inset: 10px;
            display: grid;
            place-content: center;
            border-radius: 50%;
            background: var(--ops-panel);
            line-height: 1.1;
        }

        .dial b {
            font-size: 30px;
        }

        .dial small {
            color: var(--ops-muted);
            font-size: 11px;
        }

        .settings {
            display: grid;
            flex: 1;
            justify-items: start;
            gap: 6px;
            min-width: 0;
            font-size: 12.5px;
            line-height: 1.35;
        }

        input {
            width: 100%;
            accent-color: var(--ops-accent);
            cursor: pointer;
        }

        p {
            min-height: 1.4em;
            margin: 0;
            font-size: 12px;
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AutopilotCard {
    readonly overview = input.required<TriageOverview>();
    readonly busy = input(false);
    readonly mineOnly = input(false);
    /** The confidence autopilot needs, in percent. */
    readonly limit = model.required<number>();
    readonly engage = output<void>();
    readonly toggleMine = output<void>();

    protected readonly eligible = computed(() => {
        // The same tolerance as the server: stored confidences are 4-byte floats.
        const min = this.limit() / 100 - 1e-6;
        return this.overview().candidates.filter((c) => c >= min).length;
    });
    protected readonly done = computed(() => {
        const { open, needsYou } = this.overview();
        return open ? ((open - needsYou) / open) * 100 : 100;
    });
    protected readonly forecast = computed(() => {
        const eligible = this.eligible();
        if (!this.overview().needsYou) return 'All clear. Nothing is waiting.';
        if (!eligible) return `It would leave all ${this.overview().needsYou} to you.`;
        return `It would take ${eligible} and leave you ${this.overview().needsYou - eligible}.`;
    });
}
