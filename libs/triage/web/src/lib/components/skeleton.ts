import { ChangeDetectionStrategy, Component, input } from '@angular/core';

const upTo = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Grey shapes where content is about to appear. */
@Component({
    selector: 'ops-skeleton',
    template: `
        @switch (kind()) {
            @case ('overview') {
                <i class="ops-skel title"></i>
                <i class="ops-skel bar"></i>
                <div class="cards">
                    @for (card of three; track card) {
                        <div class="ops-glass card">
                            <i class="ops-skel short"></i>
                            <i class="ops-skel block"></i>
                            <i class="ops-skel"></i>
                        </div>
                    }
                </div>
            }
            @case ('list') {
                <div class="ops-glass">
                    @for (row of rows; track row) {
                        <div class="row">
                            <i class="ops-skel ring"></i>
                            <span>
                                <i
                                    class="ops-skel"
                                    [style.width.%]="35 + ((row * 17) % 40)"
                                ></i>
                                <i class="ops-skel thin"></i>
                            </span>
                            <i class="ops-skel pill"></i>
                            <i class="ops-skel pill"></i>
                        </div>
                    }
                </div>
            }
            @case ('board') {
                <div class="columns">
                    @for (column of five; track column) {
                        <div class="ops-glass column">
                            <i class="ops-skel short"></i>
                            @for (card of three; track card) {
                                @if (card < 3 - (column % 3)) {
                                    <i class="ops-skel tile"></i>
                                }
                            }
                        </div>
                    }
                </div>
            }
            @case ('ticket') {
                <div class="row">
                    <i class="ops-skel ring"></i>
                    <span>
                        <i class="ops-skel" style="width: 80%"></i>
                        <i class="ops-skel thin"></i>
                    </span>
                </div>
                <i class="ops-skel quote"></i>
                <div class="fields">
                    @for (field of four; track field) {
                        <i class="ops-skel field"></i>
                    }
                </div>
                <i class="ops-skel field short"></i>
            }
        }
    `,
    styles: `
        :host {
            display: block;
        }

        .title {
            width: min(420px, 80%);
            height: 34px;
        }

        .bar {
            height: 18px;
            margin: 16px 0 18px;
        }

        .cards {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
            gap: 14px;
        }

        .card {
            display: grid;
            gap: 12px;
            padding: 18px;
        }

        .short {
            width: 40%;
        }

        .block {
            height: 100px;
            border-radius: var(--ops-radius);
        }

        .row {
            display: flex;
            align-items: center;
            gap: 12px;
            padding: 12px 18px;

            span {
                flex: 1;
                display: grid;
                gap: 7px;
                min-width: 0;
            }
        }

        .row + .row {
            border-top: 1px solid var(--ops-line);
        }

        .ring {
            flex: none;
            width: 40px;
            height: 40px;
            border-radius: 50%;
        }

        .thin {
            width: 28%;
            height: 10px;
        }

        .pill {
            width: 110px;
            height: 30px;
        }

        .columns {
            display: grid;
            grid-auto-flow: column;
            grid-auto-columns: minmax(160px, 1fr);
            gap: 10px;
            overflow: hidden;
        }

        .column {
            display: grid;
            align-content: start;
            gap: 10px;
            min-height: 300px;
            padding: 14px 10px;
        }

        .tile {
            height: 78px;
            border-radius: var(--ops-radius);
        }

        .quote {
            height: 130px;
            margin: 6px 0 16px;
            border-radius: var(--ops-radius);
        }

        .fields {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 12px;
            margin-bottom: 14px;
        }

        .field {
            height: 40px;
        }

        @media (max-width: 599.98px) {
            .pill {
                display: none;
            }
        }
    `,
    host: { role: 'status', 'aria-label': 'Loading' },
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Skeleton {
    readonly kind = input.required<'overview' | 'list' | 'board' | 'ticket'>();

    protected readonly three = upTo(3);
    protected readonly four = upTo(4);
    protected readonly five = upTo(5);
    protected readonly rows = upTo(8);
}
