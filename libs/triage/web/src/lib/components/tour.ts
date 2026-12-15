import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    DOCUMENT,
    inject,
    output,
    signal,
} from '@angular/core';
import { Icon } from '@opspilot/shared/ui';

const STEPS = [
    {
        target: 'mix',
        title: 'Priority bar',
        text: 'Click a colour to see only those tickets.',
    },
    {
        target: 'widgets',
        title: 'Your cockpit',
        text: 'Set how sure the AI must be, follow where tickets are routed, and see which reply is due next.',
    },
    {
        target: 'tickets',
        title: 'Confidence rings',
        text: 'The colour is priority; the ring shows how sure the AI is.',
    },
    {
        target: 'lens',
        title: 'AI Lens',
        text: 'Turn it on to see the words that say how bad each problem is.',
    },
];

/** A four-step walk through the page. Escape ends it. */
@Component({
    selector: 'ops-tour',
    imports: [Icon],
    template: `
        <strong>{{ step().title }}</strong>
        <p class="ops-muted">{{ step().text }}</p>
        <div>
            <span class="steps ops-muted">
                <button
                    type="button"
                    class="arrow back"
                    aria-label="Previous step"
                    [disabled]="index() === 0"
                    (click)="go(-1)"
                >
                    <ops-icon name="chevron" />
                </button>
                {{ index() + 1 }} of {{ total }}
                <button
                    type="button"
                    class="arrow forward"
                    aria-label="Next step"
                    [disabled]="index() === total - 1"
                    (click)="go(1)"
                >
                    <ops-icon name="chevron" />
                </button>
            </span>
            <button type="button" class="ops-btn" (click)="done.emit()">Skip</button>
            <button
                type="button"
                class="ops-btn primary"
                (click)="index() === total - 1 ? done.emit() : go(1)"
            >
                {{ index() === total - 1 ? 'Done' : 'Next' }}
            </button>
        </div>
    `,
    styles: `
        :host {
            position: fixed;
            z-index: 60;
            bottom: 24px;
            left: 50%;
            translate: -50% 0;
            box-sizing: border-box;
            width: min(420px, calc(100% - 24px));
            padding: 16px 18px;
            border: 1px solid var(--ops-line);
            border-radius: var(--ops-radius);
            background: var(--ops-panel);
            box-shadow: var(--ops-shadow);
            animation: rise 0.22s var(--ops-spring);
        }

        p {
            margin: 4px 0 12px;
        }

        div {
            display: flex;
            align-items: center;
            gap: 8px;
        }

        .steps {
            display: flex;
            align-items: center;
            gap: 8px;
            margin-right: auto;
            font-variant-numeric: tabular-nums;
        }

        .arrow {
            display: grid;
            place-items: center;
            width: 30px;
            height: 30px;
            padding: 0;
            border: 1px solid var(--ops-line);
            border-radius: 50%;
            background: var(--ops-soft);
            color: var(--ops-text);
            cursor: pointer;
        }

        .arrow:disabled {
            opacity: 0.35;
            cursor: default;
        }

        .back ops-icon {
            rotate: 90deg;
        }

        .forward ops-icon {
            rotate: -90deg;
        }

        @keyframes rise {
            from {
                opacity: 0;
                transform: translateY(14px) scale(0.94);
            }
        }
    `,
    host: {
        role: 'dialog',
        'aria-label': 'Tour',
        '(document:keydown.escape)': 'done.emit()',
        '(document:keydown.arrowleft)': 'go(-1)',
        '(document:keydown.arrowright)': 'go(1)',
    },
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Tour {
    private readonly document = inject(DOCUMENT);
    private spotted: Element | null = null;

    readonly done = output<void>();
    protected readonly total = STEPS.length;
    protected readonly index = signal(0);
    protected readonly step = computed(() => STEPS[this.index()]);

    constructor() {
        afterNextRender(() => this.spot());
        inject(DestroyRef).onDestroy(() => this.spotted?.classList.remove('ops-spot'));
    }

    protected go(by: number): void {
        const next = this.index() + by;
        if (next < 0 || next >= this.total) return;
        this.index.set(next);
        this.spot();
    }

    private spot(): void {
        this.spotted?.classList.remove('ops-spot');
        this.spotted = this.document.querySelector(`[data-tour="${this.step().target}"]`);
        this.spotted?.classList.add('ops-spot');
        this.spotted?.scrollIntoView?.({
            block: 'center',
            behavior:
                document.documentElement.dataset['motion'] === 'off' ? 'auto' : 'smooth',
        });
    }
}
