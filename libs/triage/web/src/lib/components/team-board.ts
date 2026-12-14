import { ticketKey } from '@opspilot/triage/contracts';
import {
    type CdkDragDrop,
    CdkDrag,
    CdkDropList,
    CdkDropListGroup,
    moveItemInArray,
} from '@angular/cdk/drag-drop';
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
    linkedSignal,
    output,
    signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Team, TEAM_NAMES, type TicketListItem } from '@opspilot/triage/contracts';
import { TEAM_COLORS } from '../data/labels';
import { age } from '../data/time';
import { ConfidenceRing } from './confidence-ring';
import { pickedState, SelectBox } from './select-box';

export interface TeamMove {
    ticketId: string;
    team: Team;
}

/** The tickets on this page by team. Drag one to move it to another team. */
@Component({
    selector: 'ops-team-board',
    imports: [
        CdkDrag,
        CdkDropList,
        CdkDropListGroup,
        RouterLink,
        ConfidenceRing,
        SelectBox,
    ],
    template: `
        @if (tickets().length) {
            <div class="all ops-glass">
                <ops-select-box
                    [checked]="all()"
                    [label]="
                        tickets().length > limit()
                            ? 'Select the first ' + limit() + ' tickets'
                            : 'Select all tickets on this page'
                    "
                    (flip)="toggledAll.emit(all() !== 'true')"
                />
                <span aria-hidden="true" (click)="toggledAll.emit(all() !== 'true')">
                    {{
                        tickets().length > limit()
                            ? 'Select first ' + limit()
                            : 'Select all'
                    }}
                </span>
            </div>
        }
        <div class="board" cdkDropListGroup>
            @for (column of columns(); track column.name) {
                <section
                    cdkDropList
                    [cdkDropListData]="column.team"
                    (cdkDropListDropped)="drop($event)"
                    [attr.aria-label]="column.name"
                >
                    <h3>
                        <i [style.background]="column.color"></i>{{ column.name }}
                        <span class="count ops-muted">{{ column.tickets.length }}</span>
                    </h3>
                    @for (ticket of column.tickets; track ticket.id) {
                        <div
                            class="card ops-glass ops-light"
                            cdkDrag
                            [cdkDragStartDelay]="delay"
                            [animate.enter]="ticket.id === dropped() ? '' : 'card-in'"
                            [style.--i]="$index < 8 ? $index : 8"
                            [animate.leave]="shrinking() ? 'card-out' : ''"
                            [cdkDragData]="ticket"
                            [cdkDragDisabled]="!ticket.triage"
                            [class.picked]="selected().has(ticket.id)"
                            [class.zapped]="triaged().has(ticket.id)"
                        >
                            @if (triaged().has(ticket.id)) {
                                <span class="ops-zap" aria-hidden="true"></span>
                            }
                            <ops-select-box
                                [checked]="selected().has(ticket.id) ? 'true' : 'false'"
                                [label]="'Select ' + ticket.subject"
                                [blocked]="
                                    selected().size >= limit() &&
                                    !selected().has(ticket.id)
                                "
                                (flip)="toggled.emit(ticket.id)"
                            />
                            <a
                                class="key"
                                [routerLink]="['browse', ticketKey(ticket.number)]"
                                queryParamsHandling="preserve"
                                title="Open as a full page"
                            >
                                {{ ticketKey(ticket.number) }}
                            </a>
                            <!-- Stretched over the card: the dialog opens anywhere. -->
                            <a
                                class="open"
                                [routerLink]="['tickets', ticket.id]"
                                queryParamsHandling="preserve"
                            >
                                <b>{{ ticket.subject }}</b>
                                @if (lens() && ticket.triage && ticket.quote; as quote) {
                                    <span class="ops-peek">
                                        <span>
                                            <span class="words">
                                                “
                                                @if (quote.mark) {
                                                    <mark>{{ quote.mark }}</mark
                                                    >{{ quote.after }}
                                                } @else {
                                                    {{ quote.before }}
                                                }
                                                ”
                                            </span>
                                        </span>
                                    </span>
                                }
                            </a>
                            <span class="who">
                                <ops-confidence-ring
                                    [priority]="ticket.triage?.priority ?? null"
                                    [confidence]="ticket.triage?.confidence ?? null"
                                />
                                {{ ticket.customer.name.split(' ')[0] }} ·
                                {{ age(ticket.createdAt) }}
                            </span>
                        </div>
                    }
                </section>
            }
        </div>
    `,
    styles: `
        .all {
            display: inline-flex;
            align-items: center;
            gap: 10px;
            margin-bottom: 10px;
            padding: 8px 16px 8px 10px;
            color: var(--ops-muted);
            font-size: 13px;

            span {
                cursor: pointer;
            }
        }

        .card ops-select-box {
            position: absolute;
            top: 10px;
            right: 10px;
            z-index: 1;
        }

        section .card.ops-glass.picked {
            border-color: var(--ops-accent);
            background: var(--ops-tint);
        }

        .board {
            display: grid;
            grid-auto-flow: column;
            grid-auto-columns: minmax(175px, 1fr);
            gap: 12px;
            overflow-x: auto;
            padding-bottom: 8px;
        }

        section {
            display: flex;
            flex-direction: column;
            gap: 8px;
            min-height: 260px;
            padding: 10px;
            border: 2px dashed transparent;
            border-radius: 30px;
            background: var(--ops-glass-2);
            transition:
                border-color 0.2s ease,
                background-color 0.2s ease;
        }

        section.cdk-drop-list-receiving,
        section.cdk-drop-list-dragging {
            border-color: var(--ops-accent);
            background: var(--ops-tint);
        }

        h3 {
            display: flex;
            align-items: center;
            gap: 6px;
            margin: 2px 6px 2px;
            font-size: 13px;
        }

        .count {
            margin-left: auto;
        }

        i {
            width: 8px;
            height: 8px;
            border-radius: 50%;
        }

        .card {
            display: grid;
            gap: 8px;
            padding: 12px;
            border-radius: 22px;
            font-size: 13px;
            line-height: 1.4;
            overflow-wrap: anywhere;
            cursor: grab;
        }

        a {
            color: inherit;
            text-decoration: none;
        }

        .key {
            position: relative;
            z-index: 1;
            justify-self: start;
            color: var(--ops-accent);
            font-size: 12px;
            font-weight: 700;

            &:hover {
                text-decoration: underline;
            }
        }

        .open::after {
            content: '';
            position: absolute;
            inset: 0;
            border-radius: inherit;
        }

        .open b {
            display: block;
        }

        /*
         * No drop shadow: the board scrolls sideways, so it would be cut off at
         * the board's edge and show as a dark rectangle.
         */
        section .card.ops-glass:not(.cdk-drag-preview, .cdk-drag-placeholder) {
            box-shadow:
                inset 1px 1px 1px var(--ops-hi),
                inset -1px -1px 1px var(--ops-rim);
        }

        .who {
            display: flex;
            align-items: center;
            gap: 8px;
            color: var(--ops-muted);
            font-size: 12px;
        }

        ops-confidence-ring {
            width: 30px;
            height: 30px;
            color: var(--ops-text);
            font-size: 10px;
        }

        /* The card in the hand lifts and tilts a little. */
        .cdk-drag-preview {
            box-shadow: 0 18px 40px #0006;
            background: var(--ops-panel);
            cursor: grabbing;
            animation: lift 0.2s var(--ops-ios) forwards;
        }

        /* Where it will land. */
        .cdk-drag-placeholder {
            border: 2px dashed var(--ops-accent);
            background: var(--ops-tint);
            box-shadow: none;

            * {
                visibility: hidden;
            }
        }

        /* The other cards glide aside to make room. */
        .cdk-drop-list-dragging .card:not(.cdk-drag-placeholder) {
            transition: transform 0.28s cubic-bezier(0.2, 0.8, 0.2, 1);
        }

        /* Let go: it glides into place and settles flat. */
        .cdk-drag-preview.cdk-drag-animating {
            transition: transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1);
            animation: settle 0.3s cubic-bezier(0.2, 0.8, 0.2, 1) forwards;
        }

        @keyframes lift {
            to {
                rotate: 2.5deg;
                scale: 1.04;
            }
        }

        @keyframes settle {
            from {
                rotate: 2.5deg;
                scale: 1.04;
            }
        }

        .card-in {
            animation: card-in 0.3s var(--ops-ios) calc(var(--i) * 30ms) backwards;
        }

        @keyframes card-in {
            from {
                opacity: 0;
                transform: translate(var(--dx, 0), var(--dy, 12px));
            }
        }

        /* Adding played backwards, as in the list. */
        .card-out {
            pointer-events: none;
            animation:
                card-back 0.3s var(--ops-ios) calc((9 - min(var(--i), 9)) * 30ms) reverse
                    forwards,
                card-hold 0.57s;
        }

        @keyframes card-back {
            from {
                opacity: 0;
                transform: translateY(12px);
            }
        }

        @keyframes card-hold {
            to {
                visibility: hidden;
            }
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TeamBoard {
    protected readonly ticketKey = ticketKey;
    readonly tickets = input.required<TicketListItem[]>();
    /** True while cards are being taken away, so they animate out. */
    readonly shrinking = input(false);
    /** AI Lens: a card under the pointer shows the telling words. */
    readonly lens = input(false);
    readonly selected = input.required<ReadonlySet<string>>();
    /** The most tickets that can be selected at once. */
    readonly limit = input(Infinity);
    /** Just labelled by the AI. */
    readonly triaged = input<ReadonlySet<string>>(new Set());
    readonly toggled = output<string>();
    /** True to select every card, false to select none. */
    readonly toggledAll = output<boolean>();
    readonly moved = output<TeamMove>();

    /** The state of the "select all" box. */
    protected readonly all = computed(() =>
        pickedState(this.tickets(), this.selected(), this.limit()),
    );

    /**
     * The tickets in the order shown. A drop changes it at once, so the card stays
     * where it was put while the server saves. New data keeps that order.
     */
    private readonly cards = linkedSignal<TicketListItem[], TicketListItem[]>({
        source: this.tickets,
        computation: (tickets, previous) => {
            const order = new Map(previous?.value.map((t, i) => [t.id, i]));
            const same =
                order.size === tickets.length && tickets.every((t) => order.has(t.id));
            return same
                ? [...tickets].sort((a, b) => order.get(a.id)! - order.get(b.id)!)
                : tickets;
        },
    });
    /** The card just dropped, which must not fade in again. */
    protected readonly dropped = signal('');
    /** A short hold on touch screens, so a swipe still scrolls. */
    protected readonly delay = { touch: 150, mouse: 0 };

    protected readonly columns = computed(() => {
        const tickets = this.cards();
        const unlabelled = tickets.filter((t) => !t.triage);
        const teams = Team.options.map((team) => ({
            team: team as Team | null,
            name: TEAM_NAMES[team],
            color: TEAM_COLORS[team],
            tickets: tickets.filter((t) => t.triage?.team === team),
        }));
        return unlabelled.length
            ? [
                  {
                      team: null,
                      name: 'Unassigned',
                      color: '#8e8e93',
                      tickets: unlabelled,
                  },
                  ...teams,
              ]
            : teams;
    });

    protected readonly age = age;

    protected drop(event: CdkDragDrop<Team | null, Team | null, TicketListItem>): void {
        const team = event.container.data;
        const ticket = event.item.data;
        const moved = event.container !== event.previousContainer;
        if (!team || !ticket.triage) return;
        this.dropped.set(ticket.id);
        this.cards.set(placed(this.cards(), ticket.id, team, event.currentIndex));
        if (moved) this.moved.emit({ ticketId: ticket.id, team });
    }
}

/** The list with one ticket now in `team`, at position `index` of that column. */
function placed(
    cards: TicketListItem[],
    id: string,
    team: Team,
    index: number,
): TicketListItem[] {
    const ticket = cards.find((t) => t.id === id)!;
    const next = cards.map((t) =>
        t === ticket ? { ...t, triage: { ...t.triage!, team } } : t,
    );
    const column = next.filter((t) => t.triage?.team === team);
    const from = column.findIndex((t) => t.id === id);
    const slots = column.map((t) => next.indexOf(t));
    moveItemInArray(column, from, index);
    slots.forEach((slot, i) => (next[slot] = column[i]));
    return next;
}
