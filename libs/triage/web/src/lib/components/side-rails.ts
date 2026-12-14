import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
    output,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { Icon, type IconName } from '@opspilot/shared/ui';
import {
    Priority,
    REPLY_MINUTES,
    Team,
    TEAM_NAMES,
    type TicketListQuery,
    type TriageOverview,
} from '@opspilot/triage/contracts';
import { APPROVALS, approvedCount, labelText, TEAM_LOOKS } from '../data/labels';
import { duration, minutesSince } from '../data/time';

const FILTER_KEYS = [
    'status',
    'category',
    'priority',
    'team',
    'needsYou',
    'approvedBy',
    'confidenceMin',
    'confidenceMax',
    'q',
] as const;

interface View {
    name: string;
    /** A Material icon name, unless `drawn` names one of the app's own. */
    icon?: string;
    drawn?: IconName;
    color: string;
    count?: number;
    filter: Record<string, string>;
}

/**
 * Uses the empty space beside the page on wide screens: saved views on the left,
 * what to do next on the right. Hidden when there is no room.
 */
@Component({
    selector: 'ops-side-rails',
    imports: [Icon, MatIconModule],
    templateUrl: './side-rails.html',
    styleUrl: './side-rails.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SideRails {
    readonly overview = input.required<TriageOverview>();
    readonly query = input.required<TicketListQuery>();
    readonly busy = input(false);
    /** The one filter to show, or none for every ticket. */
    readonly show = output<Record<string, string>>();
    readonly openTicket = output<string>();
    readonly label = output<void>();

    protected readonly views = computed(() => {
        const o = this.overview();
        const views: View[] = [
            { name: 'All tickets', icon: 'inbox', color: '#3e7bfa', filter: {} },
            {
                name: 'Needs you',
                icon: 'pan_tool',
                color: '#f08c00',
                count: o.needsYou,
                filter: { needsYou: 'true' },
            },
            ...APPROVALS.map(({ by, text, icon, color }) => ({
                name: text,
                ...(icon === 'planeCheck' ? { drawn: icon } : { icon }),
                color,
                // An API deployed a little behind the web app does not send the counts.
                count: approvedCount(o.approved, by),
                filter: { approvedBy: by },
            })).filter((view) => view.count || this.matches(view.filter)),
            {
                name: 'Urgent',
                icon: 'local_fire_department',
                color: '#e5484d',
                count: o.byPriority.urgent,
                filter: { priority: 'urgent' },
            },
            {
                name: 'Resolved',
                icon: 'task_alt',
                color: '#2fb457',
                count: o.resolved,
                filter: { status: 'resolved' },
            },
        ];
        return views.map((view) => ({ ...view, active: this.matches(view.filter) }));
    });

    protected readonly teams = computed(() =>
        Team.options.map((team) => ({
            name: TEAM_NAMES[team],
            ...TEAM_LOOKS[team],
            count: this.overview().byTeam[team],
            filter: { team },
            active: this.matches({ team }),
        })),
    );

    /** The most pressing of the waiting tickets: by priority, then the oldest. */
    protected readonly next = computed(() => {
        const rank = (p: Priority) => Priority.options.indexOf(p);
        return [...this.overview().runway]
            .sort(
                (a, b) =>
                    rank(b.priority) - rank(a.priority) ||
                    a.createdAt.localeCompare(b.createdAt),
            )
            .slice(0, 4)
            .map((ticket) => {
                const left =
                    REPLY_MINUTES[ticket.priority] - minutesSince(ticket.createdAt);
                return {
                    ...ticket,
                    when:
                        left < 0 ? `${duration(-left)} late` : `due in ${duration(left)}`,
                    priorityName: labelText(ticket.priority),
                };
            });
    });

    protected readonly labelled = computed(() => {
        const { open, unlabelled } = this.overview();
        return {
            done: open - unlabelled,
            of: open,
            share: open ? ((open - unlabelled) / open) * 100 : 0,
        };
    });

    /** True when exactly this filter is on. */
    private matches(wanted: Record<string, string>): boolean {
        return FILTER_KEYS.every((key) => this.query()[key] === wanted[key]);
    }
}
