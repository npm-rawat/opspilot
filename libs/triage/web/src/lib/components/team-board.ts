import { ticketKey } from '@opspilot/triage/contracts';
import {
    type CdkDragDrop,
    CdkDrag,
    CdkDropList,
    CdkDropListGroup,
    moveItemInArray,
} from '@angular/cdk/drag-drop';
import { CdkScrollable } from '@angular/cdk/scrolling';
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
    linkedSignal,
    output,
    signal,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { Team, TEAM_NAMES, type TicketListItem } from '@opspilot/triage/contracts';
import { labelText, PRIORITY_LOOKS, TEAM_COLORS } from '../data/labels';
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
        CdkScrollable,
        MatIconModule,
        RouterLink,
        ConfidenceRing,
        SelectBox,
    ],
    template: `
        @if (tickets().length) {
            <div class="ops-select-all ops-glass">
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
        <!-- Scrolls by itself while a card is held near either end. -->
        <div class="board" cdkDropListGroup cdkScrollable>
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
                            class="card"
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
                            <div class="face ops-glass ops-light">
                                @if (triaged().has(ticket.id)) {
                                    <span class="ops-zap" aria-hidden="true"></span>
                                }
                                <ops-select-box
                                    [checked]="
                                        selected().has(ticket.id) ? 'true' : 'false'
                                    "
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
                                    @if (
                                        lens() && ticket.triage && ticket.quote;
                                        as quote
                                    ) {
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
                                    <span class="name">
                                        <span>
                                            {{ ticket.customer.name.split(' ')[0] }}
                                        </span>
                                        <small>{{ age(ticket.createdAt) }}</small>
                                    </span>
                                    @if (ticket.status === 'resolved') {
                                        <span
                                            class="mark done"
                                            role="img"
                                            tabindex="0"
                                            aria-label="Resolved"
                                            data-tip="Resolved"
                                        >
                                            <mat-icon aria-hidden="true">
                                                check_circle
                                            </mat-icon>
                                        </span>
                                    }
                                    @if (ticket.triage; as triage) {
                                        @let tip =
                                            labelText(triage.priority) + ' priority';
                                        <span
                                            class="mark"
                                            role="img"
                                            tabindex="0"
                                            [style.color]="looks[triage.priority].color"
                                            [attr.aria-label]="tip"
                                            [attr.data-tip]="tip"
                                        >
                                            <mat-icon aria-hidden="true">
                                                {{ looks[triage.priority].icon }}
                                            </mat-icon>
                                        </span>
                                    }
                                </span>
                            </div>
                        </div>
                    }
                </section>
            }
        </div>
    `,
    styles: `
        .face ops-select-box {
            position: absolute;
            top: 10px;
            right: 10px;
            z-index: 1;
        }

        .board {
            display: grid;
            grid-auto-flow: column;
            grid-auto-columns: minmax(175px, 1fr);
            gap: 12px;
            overflow-x: auto;
            padding-bottom: 8px;
        }

        /* Phones: one wide column at a time, with the next one peeking in. */
        @media (max-width: 599.98px) {
            .board {
                grid-auto-columns: 80%;
                scroll-snap-type: x proximity;
            }

            section {
                scroll-snap-align: start;
            }
        }

        section {
            display: flex;
            flex-direction: column;
            gap: 8px;
            min-height: 260px;
            padding: 8px;
            border: 2px dashed transparent;
            border-radius: 16px;
            background: light-dark(#e6e6ec, #1c1c1e);
            transition:
                border-color 0.2s ease,
                background-color 0.2s ease;
        }

        /* Only the column the card is over lights up. */
        section.cdk-drop-list-dragging {
            border-color: color-mix(in srgb, var(--ops-accent) 55%, transparent);
            background: light-dark(#dce8fb, #14233b);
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
            border-radius: var(--ops-radius);
            cursor: grab;
        }

        .face {
            position: relative;
            display: grid;
            gap: 8px;
            box-sizing: border-box;
            padding: 12px;
            font-size: 13px;
            line-height: 1.4;
            overflow-wrap: anywhere;
        }

        .face.ops-glass {
            background: light-dark(#ffffff, #2c2c2e);
        }

        .picked .face.ops-glass {
            border-color: var(--ops-accent);
            background: var(--ops-tint);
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

        .who {
            display: flex;
            align-items: center;
            gap: 5px;
            color: var(--ops-muted);
            font-size: 12px;
        }

        /* Name over age: there is no room for both beside the symbols. */
        .name {
            flex: 1;
            display: grid;
            min-width: 0;
            line-height: 1.25;

            span {
                overflow: hidden;
                white-space: nowrap;
                text-overflow: ellipsis;
            }
        }

        /* A symbol above the stretched link, so hovering it names it. */
        .mark {
            position: relative;
            z-index: 2;
            display: flex;
            flex: none;
            border-radius: 50%;

            mat-icon {
                width: 22px;
                height: 22px;
                font-size: 22px;
            }
        }

        /* Anchored on the right, so the last column does not cut it off. */
        .mark::after {
            content: attr(data-tip);
            position: absolute;
            right: -4px;
            bottom: calc(100% + 6px);
            padding: 4px 10px;
            border: 1px solid var(--ops-line);
            border-radius: 10px;
            background: var(--ops-panel);
            box-shadow: 0 8px 24px #0004;
            color: var(--ops-text);
            font-size: 12px;
            font-weight: 600;
            white-space: nowrap;
            pointer-events: none;
            opacity: 0;
            translate: 0 4px;
            transition:
                opacity 0.15s var(--ops-ios),
                translate 0.18s var(--ops-spring);
        }

        .mark:hover::after,
        .mark:focus-visible::after {
            opacity: 1;
            translate: 0 0;
        }

        .done {
            color: light-dark(#1f9d4d, #4ade80);
            animation: stamp 0.3s var(--ops-spring) backwards;
        }

        @keyframes stamp {
            from {
                opacity: 0;
                scale: 1.6;
            }
        }

        ops-confidence-ring {
            width: 30px;
            height: 30px;
            color: var(--ops-text);
            font-size: 10px;
        }

        /*
         * The preview only follows the pointer. Its face does the lifting: scale on
         * the preview itself would multiply the offset CDK moves it by.
         */
        .cdk-drag-preview {
            box-sizing: border-box;
            overflow: visible;
            padding: 0;
            border: 0;
            background: none;
            cursor: grabbing;
        }

        .cdk-drag-preview .face {
            height: 100%;
            box-shadow:
                0 24px 48px #00000047,
                0 4px 12px #00000024;
            transform: scale(1.05) rotate(1.5deg);
            animation: lift 0.28s var(--ops-spring) backwards;
        }

        @keyframes lift {
            from {
                box-shadow: var(--ops-shadow);
                transform: none;
            }
        }

        /* Let go: it glides into place and settles flat on the way. */
        .cdk-drag-preview.cdk-drag-animating {
            transition: transform 0.36s var(--ops-ios);
        }

        .cdk-drag-preview.cdk-drag-animating .face {
            box-shadow: var(--ops-shadow);
            transform: none;
            animation: none;
            transition:
                transform 0.36s var(--ops-ios),
                box-shadow 0.36s var(--ops-ios);
        }

        /* Where it will land: a quiet slot. */
        .cdk-drag-placeholder .face.ops-glass {
            border-color: transparent;
            background: var(--ops-soft);
            box-shadow: none;
            animation: slot-in 0.2s var(--ops-ios);

            * {
                visibility: hidden;
            }
        }

        @keyframes slot-in {
            from {
                opacity: 0;
            }
        }

        /* The other cards, and the slot, glide to make room. */
        .cdk-drop-list-dragging .card {
            transition: transform 0.34s var(--ops-ios);
        }

        /* Snapping would fight the board scrolling under a held card. */
        .board:has(.cdk-drag-placeholder) {
            scroll-snap-type: none;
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
    protected readonly labelText = labelText;
    protected readonly looks = PRIORITY_LOOKS;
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
