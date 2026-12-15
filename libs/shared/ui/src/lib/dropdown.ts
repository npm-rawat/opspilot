import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    type ElementRef,
    input,
    output,
    signal,
    viewChild,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { Icon } from './icon';

export interface Option {
    value: string;
    text: string;
    icon?: string;
    color?: string;
}

/**
 * A pill that opens a glass menu: type to narrow it, or press a number. Focus and
 * arrow keys come from the CDK menu.
 */
@Component({
    selector: 'ops-dropdown',
    imports: [CdkMenu, CdkMenuItem, CdkMenuTrigger, MatIconModule, Icon],
    template: `
        <button
            type="button"
            class="ops-btn trigger"
            [attr.aria-label]="label() + ': ' + text()"
            [cdkMenuTriggerFor]="menu"
            (cdkMenuOpened)="opened()"
        >
            @if (!compact()) {
                <span class="label">{{ label() }}</span>
            }
            @if (selected()?.icon; as icon) {
                <mat-icon aria-hidden="true" [style.color]="selected()?.color">
                    {{ icon }}
                </mat-icon>
            }
            <span class="value">{{ text() }}</span>
            <ops-icon name="chevron" />
        </button>
        <ng-template #menu>
            <div class="menu" cdkMenu>
                <input
                    #box
                    placeholder="Type to search…"
                    [attr.aria-label]="'Search ' + label()"
                    (input)="term.set(box.value)"
                    (keydown)="type($event)"
                />
                @for (option of shown(); track option.value; let i = $index) {
                    <button
                        #item
                        type="button"
                        cdkMenuItem
                        [attr.aria-current]="option.value === (value() ?? '')"
                        (cdkMenuItemTriggered)="pick.emit(option.value)"
                    >
                        @if (option.icon) {
                            <mat-icon aria-hidden="true" [style.color]="option.color">
                                {{ option.icon }}
                            </mat-icon>
                        }
                        <span>{{ option.text }}</span>
                        @if (option.value === (value() ?? '')) {
                            <ops-icon name="check" />
                        }
                        @if (i < 9) {
                            <kbd aria-hidden="true">{{ i + 1 }}</kbd>
                        }
                    </button>
                }
            </div>
        </ng-template>
    `,
    styles: `
        :host {
            display: inline-block;
            min-width: 0;
        }

        .trigger {
            width: 100%;
            justify-content: flex-start;
            padding: 6px 11px 6px 13px;
            color: var(--ops-text);
            font-weight: 500;
        }

        .label {
            color: var(--ops-muted);
        }

        .value {
            overflow: hidden;
            text-overflow: ellipsis;
        }

        ops-icon {
            width: 14px;
            height: 14px;
        }

        .trigger ops-icon {
            margin-left: auto;
        }

        mat-icon {
            flex: none;
            width: 17px;
            height: 17px;
            font-size: 17px;
        }

        .menu {
            display: grid;
            gap: 2px;
            min-width: 220px;
            max-height: min(380px, 60vh);
            overflow: auto;
            margin: 6px 0;
            padding: 6px;
            border: 1px solid var(--ops-line);
            border-radius: var(--ops-radius);
            background: var(--ops-panel);
            box-shadow: 0 18px 44px #0004;
            animation: open 0.18s var(--ops-spring);
        }

        input {
            padding: 8px 12px;
            border: 0;
            border-bottom: 1px solid var(--ops-line);
            outline: 0;
            background: none;
            color: var(--ops-text);
            font-size: 14px;
        }

        .menu button {
            display: flex;
            align-items: center;
            gap: 10px;
            padding: 8px 12px;
            border: 0;
            border-radius: var(--ops-radius);
            background: none;
            color: var(--ops-text);
            font-size: 14px;
            text-align: left;
            cursor: pointer;
        }

        .menu kbd {
            margin-left: auto;
        }

        .menu button:hover,
        .menu button:focus-visible {
            outline: 0;
            background: var(--ops-tint);
        }

        @keyframes open {
            from {
                opacity: 0;
                transform: scale(0.85) translateY(-8px);
            }
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dropdown {
    readonly label = input.required<string>();
    readonly options = input.required<readonly Option[]>();
    readonly value = input<string | null | undefined>('');
    readonly placeholder = input('All');
    /** Shows only the value, for tight places such as a table row. */
    readonly compact = input(false);
    readonly pick = output<string>();

    private readonly box = viewChild<ElementRef<HTMLInputElement>>('box');
    private readonly item = viewChild<ElementRef<HTMLButtonElement>>('item');
    protected readonly term = signal('');
    protected readonly shown = computed(() => {
        const term = this.term().toLowerCase();
        return this.options().filter((o) => o.text.toLowerCase().includes(term));
    });
    protected readonly selected = computed(() =>
        this.options().find((o) => o.value && o.value === this.value()),
    );
    protected readonly text = computed(() => this.selected()?.text ?? this.placeholder());

    protected opened(): void {
        this.term.set('');
        setTimeout(() => this.box()?.nativeElement.focus());
    }

    protected type(event: KeyboardEvent): void {
        if (event.key === 'Escape' || event.key === 'Tab') return;
        // Otherwise the menu treats typed letters as a jump to an item.
        event.stopPropagation();
        const number = Number(event.key);
        if (number >= 1 && number <= this.shown().length) {
            event.preventDefault();
            this.clickItem(number - 1);
        } else if (event.key === 'Enter') {
            event.preventDefault();
            this.clickItem(0);
        } else if (event.key === 'ArrowDown') {
            event.preventDefault();
            this.item()?.nativeElement.focus();
        }
    }

    private clickItem(index: number): void {
        const menu = this.box()?.nativeElement.parentElement;
        menu?.querySelectorAll<HTMLButtonElement>('button')[index]?.click();
    }
}
