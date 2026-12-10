import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
    output,
} from '@angular/core';

export interface Segment {
    value: string;
    text: string;
}

/** A few choices side by side, with a thumb that slides to the chosen one. */
@Component({
    selector: 'ops-segmented',
    template: `
        @if (index() >= 0) {
            <span class="thumb" aria-hidden="true"></span>
        }
        @for (option of options(); track option.value) {
            <button
                type="button"
                [attr.aria-pressed]="option.value === value()"
                (click)="choose(option.value)"
            >
                {{ option.text }}
            </button>
        }
    `,
    styles: `
        :host {
            position: relative;
            display: inline-grid;
            grid-auto-flow: column;
            grid-auto-columns: 1fr;
            max-width: 100%;
            padding: 3px;
            border-radius: 40px;
            background: var(--ops-soft);
        }

        .thumb {
            position: absolute;
            top: 3px;
            bottom: 3px;
            left: 3px;
            width: calc((100% - 6px) / var(--count));
            border-radius: 40px;
            background: var(--ops-accent);
            transform: translateX(calc(var(--at) * 100%));
            transition: transform 0.25s var(--ops-spring);
        }

        button {
            position: relative;
            min-width: 44px;
            padding: 6px 12px;
            border: 0;
            border-radius: 40px;
            background: none;
            color: var(--ops-text);
            font-size: 13px;
            font-weight: 600;
            white-space: nowrap;
            cursor: pointer;
        }

        button[aria-pressed='true'] {
            color: #fff;
        }
    `,
    host: {
        role: 'group',
        '[attr.aria-label]': 'label()',
        '[style.--count]': 'options().length',
        '[style.--at]': 'index()',
    },
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Segmented {
    readonly label = input.required<string>();
    readonly options = input.required<readonly Segment[]>();
    readonly value = input.required<string>();
    readonly pick = output<string>();

    protected readonly index = computed(() =>
        this.options().findIndex((option) => option.value === this.value()),
    );

    protected choose(value: string): void {
        if (value !== this.value()) this.pick.emit(value);
    }
}
