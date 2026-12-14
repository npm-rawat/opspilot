import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
    linkedSignal,
    output,
} from '@angular/core';

/** A range of whole percents; null means no filter. */
export type ConfidenceRange = { min: number; max: number } | null;

const STEP = 5;
const PRESETS = [
    { name: 'Shaky', hint: 'under 70%', min: 0, max: 69 },
    { name: 'Fair', hint: '70 to 89%', min: 70, max: 89 },
    { name: 'Sure', hint: '90% and up', min: 90, max: 100 },
];

const total = (scores: readonly number[], min: number, max: number) =>
    scores.slice(min, max + 1).reduce((sum, n) => sum + n, 0);

/**
 * Filters by how sure the AI was: two handles over a chart of where the scores
 * fall, so the person sees what a range holds before letting go.
 */
@Component({
    selector: 'ops-confidence-filter',
    template: `
        <div class="head">
            <h2>AI confidence</h2>
            <p aria-live="polite">
                <b>{{ matching() }}</b> of {{ scored() }} scored
                <span>{{ low() }}% to {{ high() }}%</span>
            </p>
        </div>
        <div class="range">
            <div class="bars">
                @for (bar of bars(); track bar.from) {
                    <button
                        type="button"
                        [disabled]="!bar.count"
                        [attr.aria-label]="bar.label"
                        [title]="bar.label"
                        (click)="pick(bar.from, bar.to)"
                    >
                        <i [class.on]="bar.on" [style.height.%]="bar.height"></i>
                    </button>
                }
            </div>
            <div class="track" [style.--low.%]="low()" [style.--high.%]="high()"></div>
            <input
                type="range"
                min="0"
                max="100"
                [step]="step"
                aria-label="Lowest confidence"
                [value]="low()"
                (input)="drag('min', $event)"
                (change)="commit()"
            />
            <input
                type="range"
                min="0"
                max="100"
                [step]="step"
                aria-label="Highest confidence"
                [value]="high()"
                (input)="drag('max', $event)"
                (change)="commit()"
            />
        </div>
        <div class="presets" role="group" aria-label="Quick ranges">
            @for (p of presets(); track p.name) {
                <button
                    type="button"
                    [attr.aria-pressed]="p.active"
                    [title]="p.hint"
                    (click)="rangeChange.emit(p.active ? null : p.range)"
                >
                    {{ p.name }} <span>{{ p.count }}</span>
                </button>
            }
        </div>
    `,
    styleUrl: './confidence-filter.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfidenceFilter {
    /** Tickets per whole percent, 0 to 100. */
    readonly scores = input.required<readonly number[]>();
    readonly range = input<ConfidenceRange>(null);
    readonly rangeChange = output<ConfidenceRange>();

    protected readonly step = STEP;
    /** Follows the handles while dragging; the list changes on release. */
    protected readonly low = linkedSignal(() => this.range()?.min ?? 0);
    protected readonly high = linkedSignal(() => this.range()?.max ?? 100);

    protected readonly scored = computed(() => total(this.scores(), 0, 100));
    protected readonly matching = computed(() =>
        total(this.scores(), this.low(), this.high()),
    );
    protected readonly bars = computed(() => {
        const counts = Array.from({ length: 100 / STEP }, (_, i) => {
            const from = i * STEP;
            // The last bar also holds 100%.
            const to = from + STEP === 100 ? 100 : from + STEP - 1;
            return { from, to, count: total(this.scores(), from, to) };
        });
        const peak = Math.max(1, ...counts.map((bar) => bar.count));
        return counts.map(({ from, to, count }) => ({
            from,
            to,
            count,
            label: `${from} to ${to}%: ${count} ${count === 1 ? 'ticket' : 'tickets'}`,
            on: from + STEP > this.low() && from <= this.high(),
            // A square root keeps small groups visible beside a tall one.
            height: count ? Math.sqrt(count / peak) * 100 : 6,
        }));
    });
    protected readonly presets = computed(() => {
        const range = this.range();
        return PRESETS.map(({ name, hint, min, max }) => ({
            name,
            hint,
            range: { min, max },
            count: total(this.scores(), min, max),
            active: range?.min === min && range.max === max,
        }));
    });

    /** Shows the tickets of one bar; a second click takes the filter off. */
    protected pick(min: number, max: number): void {
        const range = this.range();
        const same = range?.min === min && range.max === max;
        this.rangeChange.emit(same ? null : { min, max });
    }

    protected drag(end: 'min' | 'max', event: Event): void {
        const input = event.target as HTMLInputElement;
        const value = Number(input.value);
        // One handle never passes the other.
        if (end === 'min') this.low.set(Math.min(value, this.high()));
        else this.high.set(Math.max(value, this.low()));
        input.value = String(end === 'min' ? this.low() : this.high());
    }

    protected commit(): void {
        const [min, max] = [this.low(), this.high()];
        this.rangeChange.emit(min === 0 && max === 100 ? null : { min, max });
    }
}
