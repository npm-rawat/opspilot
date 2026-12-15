import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
    output,
    signal,
} from '@angular/core';
import { Icon } from '@opspilot/shared/ui';
import { Team, TEAM_NAMES } from '@opspilot/triage/contracts';
import { TEAM_COLORS } from '../data/labels';

/** Where open tickets were routed: the thicker the line, the more tickets. */
@Component({
    selector: 'ops-flight-routes',
    imports: [Icon],
    template: `
        <h3>Flight routes</h3>
        <div class="map">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                @for (route of routes(); track route.team; let i = $index) {
                    <path
                        [attr.d]="
                            'M22 50 C40 50 38 ' + (i * 20 + 10) + ' 49 ' + (i * 20 + 10)
                        "
                        [style.stroke]="route.color"
                        [style.stroke-width.px]="route.width"
                        [class.hot]="hot() === route.team"
                        [class.dim]="
                            !route.count || (selected() && selected() !== route.team)
                        "
                        vector-effect="non-scaling-stroke"
                    />
                }
            </svg>
            <span class="hub"><ops-icon name="plane" />AI</span>
            @for (route of routes(); track route.team; let i = $index) {
                <button
                    type="button"
                    [style.top.%]="i * 20"
                    [attr.aria-pressed]="selected() === route.team"
                    (click)="pick.emit(selected() === route.team ? '' : route.team)"
                    (mouseenter)="hot.set(route.team)"
                    (mouseleave)="hot.set(null)"
                    (focus)="hot.set(route.team)"
                    (blur)="hot.set(null)"
                >
                    <i [style.background]="route.color"></i>
                    <span>{{ route.name }}</span>
                    <b>{{ route.count }}</b>
                </button>
            }
        </div>
        <p class="ops-muted">{{ hint() }}</p>
    `,
    styles: `
        :host {
            display: block;
        }

        h3 {
            margin: 0 0 8px;
            color: var(--ops-muted);
            font-size: 14px;
            font-weight: 600;
        }

        p {
            margin: 6px 0 0;
            font-size: 12px;
        }

        .map {
            position: relative;
            height: 118px;
        }

        svg {
            position: absolute;
            inset: 0;
            width: 100%;
            height: 100%;
        }

        path {
            fill: none;
            stroke-linecap: round;
            transition:
                stroke-width 0.25s var(--ops-ios),
                opacity 0.18s;
        }

        path.dim {
            opacity: 0.25;
        }

        path.hot {
            stroke-dasharray: 8 8;
            animation: fly 0.8s linear infinite;
            opacity: 1;
        }

        @keyframes fly {
            to {
                stroke-dashoffset: -16;
            }
        }

        .hub {
            position: absolute;
            left: 0;
            top: 50%;
            translate: 0 -50%;
            display: grid;
            place-content: center;
            justify-items: center;
            width: 54px;
            height: 54px;
            border-radius: var(--ops-radius);
            background: linear-gradient(160deg, #32ade6, var(--ops-accent));
            color: #fff;
            font-size: 11px;
        }

        button {
            position: absolute;
            left: 49%;
            right: 0;
            height: 20%;
            display: flex;
            align-items: center;
            gap: 6px;
            padding: 0 8px;
            border: 0;
            border-radius: var(--ops-radius);
            background: none;
            color: inherit;
            font-size: 12px;
            cursor: pointer;
        }

        button:hover,
        button[aria-pressed='true'] {
            background: var(--ops-tint);
        }

        i {
            flex: none;
            width: 8px;
            height: 8px;
            border-radius: 50%;
        }

        button span {
            flex: 1;
            overflow: hidden;
            text-align: left;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FlightRoutes {
    readonly counts = input.required<Record<Team, number>>();
    readonly selected = input<Team | undefined>();
    /** The chosen team, or an empty string to clear it. */
    readonly pick = output<string>();

    protected readonly hot = signal<Team | null>(null);
    protected readonly hint = computed(() => {
        const team = this.hot();
        return team
            ? `${TEAM_NAMES[team]}: ${this.counts()[team]} routed here`
            : 'Tap a team to see its tickets.';
    });
    protected readonly routes = computed(() => {
        const counts = this.counts();
        const most = Math.max(...Object.values(counts), 1);
        return Team.options.map((team) => ({
            team,
            // The card is narrow; the full name is in the hint and the details.
            name: team === 'customer_success' ? 'Success' : TEAM_NAMES[team],
            color: TEAM_COLORS[team],
            count: counts[team],
            width: counts[team] ? 2 + (counts[team] / most) * 7 : 1,
        }));
    });
}
