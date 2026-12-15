import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import {
    Priority,
    REPLY_MINUTES,
    Team,
    TEAM_NAMES,
    type TriageOverview,
} from '@opspilot/triage/contracts';
import { labelText, TEAM_COLORS } from '../data/labels';
import { duration } from '../data/time';

export type Widget = 'autopilot' | 'routes' | 'runway';

export interface WidgetData {
    widget: Widget;
    overview: TriageOverview;
}

/** What the person picked inside the dialog. */
export type WidgetPick = { team: Team } | { ticketId: string };

const TITLES: Readonly<Record<Widget, string>> = {
    autopilot: 'Autopilot',
    routes: 'Flight routes',
    runway: 'Reply runway',
};

const BANDS = [
    { name: '95% or more', min: 0.95 },
    { name: '90 to 94%', min: 0.9 },
    { name: '85 to 89%', min: 0.85 },
    { name: '80 to 84%', min: 0.8 },
    { name: 'Below 80%', min: 0 },
];

const percent = (part: number, whole: number) => (whole ? (part / whole) * 100 : 0);

function bands(candidates: number[]) {
    let above = Infinity;
    return BANDS.map(({ name, min }) => {
        // The same tolerance as the server: stored confidences are 4-byte floats.
        const floor = min - 1e-6;
        const count = candidates.filter((c) => c >= floor && c < above).length;
        above = floor;
        return { name, count, width: percent(count, candidates.length) };
    });
}

function teams(byTeam: Record<Team, number>) {
    const total = Object.values(byTeam).reduce((a, b) => a + b, 0);
    return Team.options
        .map((team) => ({
            team,
            name: TEAM_NAMES[team],
            color: TEAM_COLORS[team],
            count: byTeam[team],
            share: Math.round(percent(byTeam[team], total)),
        }))
        .sort((a, b) => b.count - a.count);
}

function waiting({ runway }: TriageOverview) {
    const now = Date.now();
    return runway
        .map((t) => {
            const left =
                REPLY_MINUTES[t.priority] - (now - Date.parse(t.createdAt)) / 60_000;
            return {
                ...t,
                left,
                priorityName: labelText(t.priority),
                due: left <= 0 ? `${duration(-left)} late` : `${duration(left)} left`,
            };
        })
        .sort(
            (a, b) =>
                Priority.options.indexOf(b.priority) -
                    Priority.options.indexOf(a.priority) || a.left - b.left,
        );
}

/** The larger view behind each dashboard widget. */
@Component({
    selector: 'ops-widget-detail',
    imports: [MatIconModule],
    template: `
        <header>
            <h2>{{ title }}</h2>
            <button type="button" class="close" aria-label="Close" (click)="ref.close()">
                <mat-icon aria-hidden="true">close</mat-icon>
            </button>
        </header>

        @switch (data.widget) {
            @case ('autopilot') {
                <dl>
                    <div>
                        <dt>Open</dt>
                        <dd>{{ o.open }}</dd>
                    </div>
                    <div>
                        <dt>Need you</dt>
                        <dd>{{ o.needsYou }}</dd>
                    </div>
                    <div>
                        <dt>Autopilot approved</dt>
                        <dd>{{ o.autopiloted }}</dd>
                    </div>
                    <div>
                        <dt>Not labelled</dt>
                        <dd>{{ o.unlabelled }}</dd>
                    </div>
                </dl>
                <h3>How sure the AI is, on tickets autopilot may take</h3>
                @for (band of bands; track band.name) {
                    <p class="bar">
                        <span>{{ band.name }}</span>
                        <i><b [style.width.%]="band.width"></b></i>
                        <strong>{{ band.count }}</strong>
                    </p>
                }
                <p class="ops-muted">
                    Urgent tickets and tickets labelled by hand always wait for a person.
                </p>
            }
            @case ('routes') {
                <p class="ops-muted">
                    Open tickets by team. Pick one to filter the list.
                </p>
                @for (row of teams; track row.team) {
                    <button
                        type="button"
                        class="bar"
                        (click)="ref.close({ team: row.team })"
                    >
                        <span>{{ row.name }}</span>
                        <i
                            ><b
                                [style.width.%]="row.share"
                                [style.background]="row.color"
                            ></b
                        ></i>
                        <strong>{{ row.count }} · {{ row.share }}%</strong>
                    </button>
                }
            }
            @case ('runway') {
                <p class="ops-muted">
                    The newest tickets of each priority that still need a person.
                </p>
                @for (ticket of waiting; track ticket.id) {
                    <button
                        type="button"
                        class="row"
                        (click)="ref.close({ ticketId: ticket.id })"
                    >
                        <span class="tag" [class]="'p-' + ticket.priority">
                            {{ ticket.priorityName }}
                        </span>
                        <span>{{ ticket.subject }}</span>
                        <strong [class.late]="ticket.left <= 0">{{ ticket.due }}</strong>
                    </button>
                } @empty {
                    <p>Nothing is waiting.</p>
                }
            }
        }
    `,
    styles: `
        * {
            box-sizing: border-box;
        }

        :host {
            display: block;
            max-height: 80vh;
            overflow: auto;
            padding: 18px 20px;
        }

        header {
            display: flex;
            align-items: center;
            justify-content: space-between;
        }

        h2 {
            margin: 0;
            font: var(--mat-sys-title-large);
        }

        h3 {
            font: var(--mat-sys-title-small);
        }

        button {
            border: 0;
            color: inherit;
            font: var(--mat-sys-body-medium);
            cursor: pointer;
        }

        .close {
            display: grid;
            place-items: center;
            width: 36px;
            height: 36px;
            border-radius: 50%;
            background: var(--ops-soft);
        }

        dl {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
            gap: 8px;
        }

        dl div {
            padding: 10px 14px;
            border-radius: var(--ops-radius);
            background: var(--ops-soft);
        }

        dt {
            font: var(--mat-sys-label-medium);
            color: var(--ops-muted);
        }

        dd {
            margin: 0;
            font: var(--mat-sys-headline-medium);
        }

        .bar,
        .row {
            display: grid;
            align-items: center;
            gap: 12px;
            width: 100%;
            margin: 0 0 4px;
            padding: 8px 10px;
            border-radius: var(--ops-radius);
            background: none;
            text-align: left;
        }

        .bar {
            grid-template-columns: minmax(90px, 130px) 1fr auto;
        }

        .row {
            grid-template-columns: 64px 1fr auto;
        }

        button.bar:hover,
        .row:hover {
            background: var(--ops-tint);
        }

        i {
            display: block;
            height: 10px;
            overflow: hidden;
            border-radius: 10px;
            background: var(--ops-soft);
        }

        i b {
            display: block;
            height: 100%;
            border-radius: 10px;
            background: var(--ops-accent);
        }

        .tag {
            padding: 2px 8px;
            border-radius: var(--ops-radius);
            background: color-mix(in srgb, var(--c) 22%, transparent);
            font: var(--mat-sys-label-medium);
            text-align: center;
        }

        .late {
            color: #ff5a52;
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WidgetDetail {
    protected readonly data = inject<WidgetData>(MAT_DIALOG_DATA);
    protected readonly ref = inject<MatDialogRef<WidgetDetail, WidgetPick>>(MatDialogRef);

    protected readonly o = this.data.overview;
    protected readonly title = TITLES[this.data.widget];
    protected readonly bands = bands(this.o.candidates);
    protected readonly teams = teams(this.o.byTeam);
    protected readonly waiting = waiting(this.o);
}
