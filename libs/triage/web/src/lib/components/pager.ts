import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    type ElementRef,
    input,
    output,
    signal,
    viewChild,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { Segmented } from '@opspilot/shared/ui';

/** The API accepts up to 100. */
const SIZES = ['10', '20', '50', '100'].map((n) => ({ value: n, text: n }));

@Component({
    selector: 'ops-pager',
    imports: [MatIconModule, Segmented],
    template: `
        <span class="count ops-glass">
            <mat-icon aria-hidden="true">confirmation_number</mat-icon>
            <span
                ><b>{{ range() }}</b> {{ total() ? 'of ' + total() : '' }}</span
            >
        </span>
        <span class="sizes ops-glass">
            <span class="per">Per page</span>
            <ops-segmented
                label="Tickets per page"
                [options]="sizes"
                [value]="'' + pageSize()"
                (pick)="sizeChange.emit(+$event)"
            />
        </span>
        <span class="pages">
            <nav class="ops-glass" aria-label="Ticket pages">
                <button
                    type="button"
                    aria-label="Previous page"
                    [disabled]="page() <= 1"
                    (click)="go.emit(page() - 1)"
                >
                    <mat-icon aria-hidden="true">chevron_left</mat-icon>
                </button>
                @for (item of items(); track $index) {
                    @if (item) {
                        <button
                            type="button"
                            [attr.aria-label]="'Page ' + item"
                            [attr.aria-current]="item === page() ? 'page' : null"
                            (click)="go.emit(item)"
                        >
                            {{ item }}
                        </button>
                    } @else {
                        <span aria-hidden="true">…</span>
                    }
                }
                <button
                    type="button"
                    aria-label="Next page"
                    [disabled]="page() >= pages()"
                    (click)="go.emit(page() + 1)"
                >
                    <mat-icon aria-hidden="true">chevron_right</mat-icon>
                </button>
            </nav>
            @if (pages() > 1) {
                <span class="jump ops-glass" [class.open]="jumping()">
                    @if (jumping()) {
                        <label>
                            Go to
                            <input
                                #box
                                type="text"
                                inputmode="numeric"
                                autocomplete="off"
                                aria-label="Page number"
                                [attr.maxlength]="('' + pages()).length"
                                [placeholder]="page()"
                                (input)="box.value = digits(box.value)"
                                (keydown.enter)="jump()"
                                (keydown.escape)="
                                    $event.stopPropagation(); jumping.set(false)
                                "
                            />
                            <span class="ops-muted">of {{ pages() }}</span>
                        </label>
                    }
                    <button
                        type="button"
                        aria-label="Jump to page"
                        title="Jump to page"
                        [attr.aria-expanded]="jumping()"
                        (click)="jumping() ? jump() : jumping.set(true)"
                    >
                        <mat-icon aria-hidden="true">
                            {{ jumping() ? 'arrow_forward' : 'search' }}
                        </mat-icon>
                    </button>
                </span>
            }
        </span>
    `,
    styles: `
        :host {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            margin-top: 14px;
            font: var(--mat-sys-body-medium);
        }

        .count,
        .sizes {
            display: flex;
            align-items: center;
            gap: 8px;
            min-height: 42px;
            border-radius: var(--ops-radius);
        }

        .count {
            padding: 0 16px 0 12px;
        }

        .count mat-icon {
            width: 18px;
            height: 18px;
            font-size: 18px;
            color: var(--ops-accent);
        }

        b,
        .per {
            font-weight: 700;
        }

        .sizes {
            margin-left: auto;
            padding: 0 4px 0 16px;
        }

        .pages {
            display: flex;
            flex-wrap: wrap;
            justify-content: center;
            gap: 8px;
        }

        .jump {
            display: flex;
            align-items: center;
            padding: 4px;
            border-radius: var(--ops-radius);
        }

        .open button {
            background: var(--ops-accent);
            color: #fff;
        }

        label {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 0 10px;
            font: var(--mat-sys-label-large);
            white-space: nowrap;
            animation: unfold 0.22s var(--ops-ios);
        }

        input {
            width: 4ch;
            padding: 3px 4px;
            border: 0;
            border-bottom: 2px solid var(--ops-line);
            outline: 0;
            background: none;
            color: inherit;
            font: inherit;
            font-weight: 700;
            text-align: center;
            transition: border-color 0.18s ease;
        }

        input:focus {
            border-bottom-color: var(--ops-accent);
        }

        input::placeholder {
            color: var(--ops-muted);
            font-weight: 400;
        }

        @keyframes unfold {
            from {
                opacity: 0;
                transform: translateX(10px);
            }
        }

        nav {
            display: flex;
            align-items: center;
            gap: 2px;
            padding: 4px;
            border-radius: var(--ops-radius);
        }

        button {
            display: grid;
            place-items: center;
            min-width: 34px;
            height: 34px;
            padding: 0 6px;
            border: 0;
            border-radius: var(--ops-radius);
            background: none;
            color: inherit;
            font: var(--mat-sys-label-large);
            cursor: pointer;
            transition:
                background-color 0.16s var(--ops-ios),
                scale 0.16s var(--ops-spring);
        }

        button:hover:enabled {
            background: var(--ops-tint);
        }

        button:active:enabled {
            scale: 0.9;
        }

        button[aria-current='page'] {
            background: var(--ops-accent);
            color: #fff;
        }

        button:disabled {
            opacity: 0.35;
            cursor: default;
        }

        @media (max-width: 599px) {
            :host {
                justify-content: center;
            }

            .sizes {
                margin-left: 0;
            }
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Pager {
    readonly page = input.required<number>();
    readonly pageSize = input.required<number>();
    readonly total = input.required<number>();
    readonly go = output<number>();
    /** A new number of items per page. */
    readonly sizeChange = output<number>();

    protected readonly sizes = SIZES;
    protected readonly jumping = signal(false);
    private readonly box = viewChild<ElementRef<HTMLInputElement>>('box');

    constructor() {
        effect(() => this.box()?.nativeElement.focus());
    }

    protected digits(text: string): string {
        return text.replace(/\D/g, '');
    }

    /** Goes to the typed page; a number past the end means the last page. */
    protected jump(): void {
        const wanted = Number(this.box()?.nativeElement.value);
        this.jumping.set(false);
        if (!wanted) return;
        const page = Math.min(wanted, this.pages());
        if (page !== this.page()) this.go.emit(page);
    }

    protected readonly pages = computed(() =>
        Math.max(1, Math.ceil(this.total() / this.pageSize())),
    );
    protected readonly range = computed(() => {
        const first = (this.page() - 1) * this.pageSize() + 1;
        const last = Math.min(this.page() * this.pageSize(), this.total());
        return this.total() ? `${first}–${last}` : 'No tickets';
    });
    /** The first, the last and the neighbours of this page; 0 marks a gap. */
    protected readonly items = computed(() => {
        const page = this.page();
        const pages = this.pages();
        const shown = [...new Set([1, page - 1, page, page + 1, pages])]
            .filter((n) => n >= 1 && n <= pages)
            .sort((a, b) => a - b);
        return shown.flatMap((n, i) => (i && n - shown[i - 1] > 1 ? [0, n] : [n]));
    });
}
