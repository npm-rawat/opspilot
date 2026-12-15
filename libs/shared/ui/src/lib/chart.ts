import {
    afterRenderEffect,
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    type ElementRef,
    inject,
    input,
    viewChild,
} from '@angular/core';
import {
    BarController,
    BarElement,
    CategoryScale,
    Chart,
    type ChartConfiguration,
    Legend,
    LinearScale,
    LineController,
    LineElement,
    PointElement,
    Tooltip,
} from 'chart.js';
import { Preferences } from './preferences';
import { Theme } from './theme';

Chart.register(
    BarController,
    BarElement,
    CategoryScale,
    Legend,
    LinearScale,
    LineController,
    LineElement,
    PointElement,
    Tooltip,
);

/**
 * A Chart.js chart that fills its box. Text and grid follow the theme, and it only
 * moves when animations are set to full. Give the host a height, and give the same
 * numbers as text nearby: a canvas says nothing to a screen reader.
 */
@Component({
    selector: 'ops-chart',
    template: '<canvas #canvas role="img" [attr.aria-label]="label()"></canvas>',
    styles: `
        :host {
            display: block;
            position: relative;
            min-width: 0;
            /* Read back by the chart: a canvas cannot resolve light-dark() itself. */
            color: var(--ops-muted);
            border-color: var(--ops-line);
        }

        canvas {
            border-color: inherit;
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpsChart {
    readonly config = input.required<ChartConfiguration>();
    readonly label = input.required<string>();

    private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
    private readonly theme = inject(Theme);
    private readonly preferences = inject(Preferences);
    private chart?: Chart;

    constructor() {
        afterRenderEffect(() => {
            const { type, data, options } = this.config();
            const moves = this.preferences.motion() === 'full';
            // Redrawn so the new theme's colours are read.
            this.theme.dark();

            const canvas = this.canvas().nativeElement;
            const style = getComputedStyle(canvas);
            Chart.defaults.color = style.color;
            Chart.defaults.font.family = style.fontFamily;
            Chart.defaults.borderColor = style.borderTopColor;

            this.chart?.destroy();
            this.chart = new Chart(canvas, {
                type,
                data,
                options: {
                    ...options,
                    maintainAspectRatio: false,
                    ...(moves ? {} : { animation: false }),
                },
            });
        });
        inject(DestroyRef).onDestroy(() => this.chart?.destroy());
    }
}
