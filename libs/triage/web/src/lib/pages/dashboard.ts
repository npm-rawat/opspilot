import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { errorMessage, Icon, Segmented, Theme } from '@opspilot/shared/ui';
import { OpsChart } from '@opspilot/shared/ui/chart';
import {
    type CallUsage,
    Category,
    OverrideField,
    Priority,
    type TriageStats,
} from '@opspilot/triage/contracts';
import type { ChartConfiguration } from 'chart.js';
import { labelText } from '../data/labels';
import { TicketsApi } from '../data/tickets-api';

const RANGES = [
    { value: '7', text: '7 days' },
    { value: '30', text: '30 days' },
    { value: '90', text: '90 days' },
];
const DEFAULT_RANGE = '90';

/** The same colours the rest of the app gives a priority. */
const PRIORITY_COLORS: Readonly<Record<Priority, string>> = {
    low: '#8e8e93',
    medium: '#3e7bfa',
    high: '#f08c00',
    urgent: '#e5484d',
};

/** Checked for colour-blind separation and contrast on each theme's panel. */
const SERIES = {
    light: { first: '#2a78d6', second: '#eb6834' },
    dark: { first: '#3987e5', second: '#d95926' },
};

const DAY = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
});
const dayText = (date: string) => DAY.format(new Date(`${date}T00:00:00Z`));

/** `null` when there is nothing to take a share of. */
export function percent(part: number, whole: number): number | null {
    return whole ? Math.round((part / whole) * 100) : null;
}

/** 850 ms, 2.4 s. */
export function duration(ms: number | null): string {
    if (ms === null) return '—';
    return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/** The first day of a range that ends today, as the API counts days (UTC). */
export function firstDay(days: number, now = new Date()): string {
    return new Date(now.getTime() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
}

function bars(
    labels: string[],
    values: number[],
    colors: string | string[],
    sideways = false,
): ChartConfiguration {
    const value = { beginAtZero: true, ticks: { precision: 0 } };
    const name = { grid: { display: false } };
    return {
        type: 'bar',
        data: {
            labels,
            datasets: [
                {
                    label: 'Tickets',
                    data: values,
                    backgroundColor: colors,
                    borderRadius: 4,
                    maxBarThickness: 26,
                },
            ],
        },
        options: {
            indexAxis: sideways ? 'y' : 'x',
            // One series: the heading names it.
            plugins: { legend: { display: false } },
            scales: sideways ? { x: value, y: name } : { x: name, y: value },
        },
    };
}

/** How triage is going: what arrived, how often the model was right, what it cost. */
@Component({
    selector: 'ops-dashboard',
    imports: [DecimalPipe, RouterLink, Icon, OpsChart, Segmented],
    templateUrl: './dashboard.html',
    styleUrl: './dashboard.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dashboard {
    private readonly api = inject(TicketsApi);
    private readonly router = inject(Router);
    private readonly route = inject(ActivatedRoute);
    private readonly theme = inject(Theme);
    private readonly params = toSignal(this.route.queryParams, {
        initialValue: this.route.snapshot.queryParams,
    });

    protected readonly ranges = RANGES;
    protected readonly duration = duration;
    protected readonly dayText = dayText;
    protected readonly labelText = labelText;

    /** In the URL, so a view can be bookmarked and survives reload. */
    protected readonly range = computed(() => {
        const days: unknown = this.params()['days'];
        return RANGES.find((range) => range.value === days)?.value ?? DEFAULT_RANGE;
    });
    protected readonly stats = rxResource({
        params: () => this.range(),
        stream: ({ params }) => this.api.stats({ from: firstDay(Number(params)) }),
    });
    protected readonly data = computed(() =>
        this.stats.hasValue() ? this.stats.value() : undefined,
    );
    protected readonly error = computed(() => {
        const error = this.stats.error();
        return error ? errorMessage(error) : '';
    });
    private readonly series = computed(() =>
        this.theme.dark() ? SERIES.dark : SERIES.light,
    );

    protected readonly volume = computed((): ChartConfiguration | undefined => {
        const stats = this.data();
        if (!stats) return undefined;
        const { first, second } = this.series();
        const line = (label: string, data: number[], color: string) => ({
            label,
            data,
            borderColor: color,
            backgroundColor: color,
            borderWidth: 2,
            pointRadius: 0,
            pointHoverRadius: 5,
            tension: 0.25,
            cubicInterpolationMode: 'monotone' as const,
        });
        return {
            type: 'line',
            data: {
                labels: stats.volume.map((day) => dayText(day.date)),
                datasets: [
                    line(
                        'Arrived',
                        stats.volume.map((day) => day.created),
                        first,
                    ),
                    line(
                        'Resolved',
                        stats.volume.map((day) => day.resolved),
                        second,
                    ),
                ],
            },
            options: {
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: { display: true, labels: { boxWidth: 12, boxHeight: 3 } },
                },
                scales: {
                    x: { grid: { display: false }, ticks: { maxTicksLimit: 6 } },
                    y: { beginAtZero: true, ticks: { precision: 0 } },
                },
            },
        };
    });

    /** Largest first, so the chart reads as a ranking. */
    protected readonly categories = computed(() => {
        const counts = this.data()?.byCategory;
        return Category.options
            .map((key) => ({ name: labelText(key), count: counts?.[key] ?? 0 }))
            .sort((a, b) => b.count - a.count);
    });
    protected readonly categoryChart = computed(() =>
        bars(
            this.categories().map((c) => c.name),
            this.categories().map((c) => c.count),
            this.series().first,
            true,
        ),
    );
    protected readonly priorities = computed(() => {
        const counts = this.data()?.byPriority;
        return Priority.options.map((key) => ({
            key,
            name: labelText(key),
            count: counts?.[key] ?? 0,
        }));
    });
    protected readonly priorityChart = computed(() =>
        bars(
            this.priorities().map((p) => p.name),
            this.priorities().map((p) => p.count),
            this.priorities().map((p) => PRIORITY_COLORS[p.key]),
        ),
    );

    protected readonly tiles = computed(() => {
        const stats = this.data();
        if (!stats) return [];
        const { tickets, overrides, llm } = stats;
        const rate = percent(overrides.corrected, overrides.suggested);
        const resolved = stats.volume.reduce((total, day) => total + day.resolved, 0);
        return [
            {
                name: 'Tickets arrived',
                value: String(tickets.total),
                note: `${tickets.unlabelled} without labels`,
            },
            { name: 'Resolved', value: String(resolved), note: 'in this range' },
            {
                name: 'Override rate',
                value: rate === null ? '—' : `${rate}%`,
                note: overrides.suggested
                    ? `${overrides.corrected} of ${overrides.suggested} AI suggestions corrected`
                    : 'No AI suggestions yet',
            },
            {
                name: 'Slowest 5% AI calls',
                value: duration(llm.latencyP95Ms),
                note: llm.calls
                    ? `p95; half finish within ${duration(llm.latencyP50Ms)}`
                    : 'No AI calls yet',
            },
        ];
    });

    /** Only reviews of AI drafts. "Rejected" shows only if the API recorded any. */
    protected readonly reviews = computed(() => {
        const reviews = this.data()?.reviews;
        if (!reviews) return { total: 0, parts: [], edited: null };
        const { approve, edit, reject, meanEditRatio } = reviews;
        const total = approve + edit + reject;
        const { first, second } = this.series();
        const parts = [
            { name: 'Sent as written', count: approve, color: first },
            { name: 'Edited first', count: edit, color: second },
            ...(reject ? [{ name: 'Rejected', count: reject, color: '#8e8e93' }] : []),
        ].map((part) => ({ ...part, share: percent(part.count, total) ?? 0 }));
        const edited = meanEditRatio === null ? null : Math.round(meanEditRatio * 100);
        return { total, parts, edited };
    });

    protected readonly corrections = computed(() => {
        const overrides = this.data()?.overrides;
        const most = Math.max(1, ...Object.values(overrides?.byField ?? {}));
        return OverrideField.options.map((field) => {
            const count = overrides?.byField[field] ?? 0;
            return { name: labelText(field), count, width: (count / most) * 100 };
        });
    });

    protected readonly tasks = computed((): (CallUsage & { name: string })[] => {
        const llm: TriageStats['llm'] | undefined = this.data()?.llm;
        if (!llm?.byTask.length) return [];
        return [
            ...llm.byTask.map((row) => ({ ...row, name: labelText(row.task) })),
            { ...llm, name: 'All' },
        ];
    });

    protected setRange(days: string): void {
        void this.router.navigate([], {
            queryParams: { days: days === DEFAULT_RANGE ? null : days },
            replaceUrl: true,
        });
    }
}
