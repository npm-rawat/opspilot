import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
    output,
    signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from '@opspilot/shared/ui';
import { Priority, REPLY_MINUTES, type RunwayTicket } from '@opspilot/triage/contracts';
import { labelText } from '../data/labels';
import { duration, minutesSince } from '../data/time';

/** Late planes wait side by side at the end of the lane; the rest are counted. */
const LATE_SHOWN = 3;
const GAP = 30;
const HINT = 'Each plane is a ticket. Tap one to open it.';

/** Each plane is a ticket moving towards the time its first reply is due. */
@Component({
    selector: 'ops-reply-runway',
    imports: [Icon, RouterLink],
    template: `
        <h3>Reply runway</h3>
        @for (lane of lanes(); track lane.priority) {
            <div class="lane" [class]="'p-' + lane.priority">
                <span>{{ lane.name }}</span>
                <div class="track">
                    @for (jet of lane.jets; track jet.id) {
                        <a
                            class="jet"
                            [class.late]="jet.late"
                            [style.left]="jet.left"
                            [routerLink]="['tickets', jet.id]"
                            queryParamsHandling="preserve"
                            [attr.aria-label]="jet.note"
                            [title]="jet.note"
                            (mouseenter)="hint.set(jet.note)"
                            (mouseleave)="hint.set(null)"
                        >
                            <ops-icon name="plane" />
                        </a>
                    }
                    @if (lane.more) {
                        <button
                            type="button"
                            class="more"
                            [style.right.px]="lane.moreAt"
                            [attr.aria-label]="
                                lane.more + ' more late ' + lane.name + ' tickets'
                            "
                            (click)="details.emit()"
                        >
                            +{{ lane.more }} late
                        </button>
                    }
                </div>
            </div>
        }
        <p class="axis ops-muted"><span>just in</span><span>reply due</span></p>
        <p class="hint ops-muted">{{ hint() ?? idle }}</p>
    `,
    styles: `
        :host {
            display: block;
        }

        h3 {
            margin: 0 0 10px;
            color: var(--ops-muted);
            font-size: 14px;
            font-weight: 600;
        }

        .lane {
            display: grid;
            grid-template-columns: 52px minmax(0, 1fr);
            align-items: center;
            gap: 12px;
            margin-bottom: 5px;
            color: var(--ops-muted);
            font-size: 12px;
        }

        .track {
            position: relative;
            height: 22px;
            margin-right: 14px;
            border-right: 3px solid var(--c);
            border-radius: var(--ops-radius);
            background: var(--ops-soft);
        }

        .track::before {
            content: '';
            position: absolute;
            left: 8px;
            right: 8px;
            top: 50%;
            border-top: 2px dashed var(--ops-line);
        }

        .jet {
            position: absolute;
            top: 50%;
            translate: -50% -50%;
            display: grid;
            place-content: center;
            width: 24px;
            height: 24px;
            border-radius: 50%;
            background: var(--c);
            box-shadow: 0 3px 9px color-mix(in srgb, var(--c) 55%, transparent);
            color: #fff;
            transition: scale 0.22s var(--ops-spring);
        }

        .jet:hover,
        .jet:focus-visible {
            z-index: 2;
            scale: 1.25;
        }

        .jet.late {
            outline: 2px solid #ff3b30;
            outline-offset: 1px;
        }

        ops-icon {
            width: 13px;
            height: 13px;
            rotate: 45deg;
        }

        .more {
            position: absolute;
            top: 50%;
            translate: 0 -50%;
            padding: 0 8px;
            border: 0;
            border-radius: var(--ops-radius);
            background: var(--ops-panel);
            color: var(--ops-text);
            font-size: 11px;
            font-weight: 600;
            line-height: 18px;
            white-space: nowrap;
            cursor: pointer;
        }

        .axis {
            display: flex;
            justify-content: space-between;
            margin: 2px 0 0 64px;
            font-size: 11px;
        }

        .hint {
            margin: 4px 0 0;
            overflow: hidden;
            font-size: 12px;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReplyRunway {
    readonly tickets = input.required<RunwayTicket[]>();
    readonly late = input<Partial<Record<Priority, number>> | undefined>();
    /** The person wants to see the late tickets that have no plane. */
    readonly details = output<void>();

    protected readonly idle = HINT;
    protected readonly hint = signal<string | null>(null);

    protected readonly lanes = computed(() =>
        [...Priority.options].reverse().map((priority) => {
            const allowed = REPLY_MINUTES[priority];
            const mine = this.tickets()
                .filter((t) => t.priority === priority)
                .map((t) => ({ ...t, waited: minutesSince(t.createdAt) }));
            const flying = mine
                .filter((t) => t.waited < allowed)
                .map((t) => ({
                    id: t.id,
                    late: false,
                    left: `${(t.waited / allowed) * 100}%`,
                    note: `${t.subject}: ${duration(allowed - t.waited)} left to reply`,
                }));
            const overdue = mine.filter((t) => t.waited >= allowed);
            const waiting = overdue.slice(0, LATE_SHOWN).map((t, i) => ({
                id: t.id,
                late: true,
                left: `calc(100% - ${i * GAP + 4}px)`,
                note: `${t.subject}: reply is ${duration(t.waited - allowed)} late`,
            }));
            return {
                priority,
                name: labelText(priority),
                jets: [...flying, ...waiting],
                more: Math.max(0, (this.late()?.[priority] ?? 0) - waiting.length),
                moreAt: waiting.length * GAP,
            };
        }),
    );
}
