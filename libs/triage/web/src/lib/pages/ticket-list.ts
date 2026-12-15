import {
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    effect,
    ElementRef,
    inject,
    linkedSignal,
    signal,
    untracked,
} from '@angular/core';
import { rxResource, takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute, Router, RouterOutlet } from '@angular/router';
import {
    errorMessage,
    Icon,
    Preferences,
    ShellActions,
    Theme,
} from '@opspilot/shared/ui';
import { Dropdown } from '@opspilot/shared/ui/dropdown';
import {
    Priority,
    TEAM_NAMES,
    type TicketDetail,
    TicketListQuery,
    type TicketListResponse,
    type TriageCorrection,
} from '@opspilot/triage/contracts';
import { concatMap, from, type Observable, type Subscription, toArray } from 'rxjs';
import { AutopilotCard } from '../components/autopilot-card';
import { type Batch, BatchProgress } from '../components/batch-progress';
import { type Command, CommandPalette } from '../components/command-palette';
import { ConfidenceFilter, type ConfidenceRange } from '../components/confidence-filter';
import { FlightRoutes } from '../components/flight-routes';
import { Pager } from '../components/pager';
import { LensSwitch } from '../components/lens-switch';
import { ReplyRunway } from '../components/reply-runway';
import { SideRails } from '../components/side-rails';
import { Skeleton } from '../components/skeleton';
import { TeamBoard, type TeamMove } from '../components/team-board';
import { type LabelEdit, TicketTable } from '../components/ticket-table';
import { Tour } from '../components/tour';
import {
    type Widget,
    type WidgetData,
    WidgetDetail,
    type WidgetPick,
} from '../components/widget-detail';
import {
    APPROVALS,
    approvedCount,
    LABEL_FIELDS,
    labelText,
    STATUS_OPTIONS,
    valueText,
} from '../data/labels';
import { TicketsApi } from '../data/tickets-api';
import { Workspace } from '../data/workspace';

const SORT_OPTIONS = [
    { value: '-createdAt', text: 'Newest first' },
    { value: 'createdAt', text: 'Oldest first' },
    { value: '-priority', text: 'Highest priority' },
    { value: 'priority', text: 'Lowest priority' },
];

const withAll = (options: readonly { value: string; text: string }[]) => [
    { value: '', text: 'All' },
    ...options,
];
const CATEGORY_OPTIONS = withAll(
    LABEL_FIELDS.find((field) => field.key === 'category')!.options,
);
/** Marks the Status entries that filter by who approved, not by status. */
const BY = 'by:';

/** A wait in words, for "try again in …". */
const wait = (seconds: number) => {
    if (seconds < 90) return `${seconds} seconds`;
    const minutes = Math.ceil(seconds / 60);
    return minutes < 90 ? `${minutes} minutes` : `${Math.ceil(minutes / 60)} hours`;
};

const count = (n: number) => `${n} ${n === 1 ? 'ticket' : 'tickets'}`;

/** Everything that decides which list this is; the page and its size do not. */
const filtersOf = ({ page: _, pageSize: __, ...filters }: TicketListQuery) =>
    JSON.stringify(filters);

@Component({
    selector: 'ops-ticket-list',
    imports: [
        RouterOutlet,
        SideRails,
        Skeleton,
        Icon,
        AutopilotCard,
        BatchProgress,
        ConfidenceFilter,
        Dropdown,
        FlightRoutes,
        Pager,
        LensSwitch,
        ReplyRunway,
        TeamBoard,
        TicketTable,
        Tour,
    ],
    templateUrl: './ticket-list.html',
    styleUrl: './ticket-list.scss',
    host: {
        '(document:keydown)': 'shortcut($event)',
        '[class.on-board]': "view() === 'board'",
    },
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TicketList {
    private readonly api = inject(TicketsApi);
    private readonly router = inject(Router);
    private readonly route = inject(ActivatedRoute);
    private readonly dialog = inject(MatDialog);
    private readonly snackBar = inject(MatSnackBar);
    private readonly theme = inject(Theme);
    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    protected readonly preferences = inject(Preferences);
    private readonly params = toSignal(this.route.queryParams, {
        initialValue: this.route.snapshot.queryParams,
    });

    /** The URL holds the filters, so a view can be bookmarked and survives reload. */
    protected readonly query = computed(() => {
        const { pageSize, sort } = this.preferences.settings();
        const parsed = TicketListQuery.safeParse({ pageSize, sort, ...this.params() });
        return parsed.success ? parsed.data : TicketListQuery.parse({ pageSize, sort });
    });
    protected readonly tickets = rxResource({
        params: () => this.query(),
        stream: ({ params }) => this.api.list(params),
    });
    /** The last count that loaded, so the pager stays put while a page loads. */
    protected readonly total = linkedSignal<number | undefined, number | undefined>({
        source: () => (this.tickets.hasValue() ? this.tickets.value().total : undefined),
        computation: (total, previous) => total ?? previous?.value,
    });
    /**
     * The tickets on screen. While only the page or its size changes, the old rows
     * stay until the new ones arrive, so they can move instead of blinking.
     */
    protected readonly shown = linkedSignal<
        { loaded: TicketListResponse | undefined; filters: string },
        { page: TicketListResponse | undefined; filters: string }
    >({
        source: () => {
            const loaded = this.tickets.hasValue() ? this.tickets.value() : undefined;
            return { loaded, filters: filtersOf(this.query()) };
        },
        computation: ({ loaded, filters }, previous) => {
            if (loaded) return { page: loaded, filters };
            const before = previous?.value;
            return {
                page: before?.filters === filters ? before.page : undefined,
                filters,
            };
        },
    });
    /** What the person just did to the list, which decides how rows move. */
    protected readonly turn = signal<'next' | 'prev' | 'grow' | 'shrink' | null>(null);
    protected readonly overview = rxResource({ stream: () => this.api.overview() });
    protected readonly error = computed(() => {
        const error = this.tickets.error();
        // The resource wraps an HTTP error, which is not an `Error` instance.
        return error ? errorMessage(error.cause ?? error) : '';
    });
    private readonly workspace = inject(Workspace);
    private readonly shell = inject(ShellActions);
    protected readonly view = signal(this.lastView());
    /** True once the view has been switched, so the first render does not slide. */
    protected readonly switched = linkedSignal<'list' | 'board', boolean>({
        source: this.view,
        computation: (_, previous) => previous !== undefined,
    });
    protected readonly busy = signal(false);
    /** The bulk AI triage that is running, or the one that stopped early. */
    protected readonly batch = signal<Batch | null>(null);
    protected readonly triaging = computed(() => {
        const batch = this.batch();
        return !!batch && !batch.error && !batch.stopped;
    });
    /** Tickets the AI has just labelled, which light up for a moment. */
    protected readonly justTriaged = signal<ReadonlySet<string>>(new Set());
    protected readonly lens = signal(this.preferences.settings().lens);
    private batchRun?: Subscription;
    protected readonly touring = signal(false);
    /** The confidence autopilot needs, in percent. */
    protected readonly limit = signal(this.preferences.settings().autopilotLimit);
    private readonly allowance = rxResource({ stream: () => this.api.allowance() });
    /** The most tickets to select at once; no limit while it is not known. */
    protected readonly limitPerRun = computed(() =>
        this.allowance.hasValue() ? this.allowance.value().limit : Infinity,
    );
    /**
     * Selected ticket ids; a new page or filter starts empty. A new page size keeps
     * them, less any that are no longer on screen once its rows have arrived.
     */
    protected readonly selected = linkedSignal<
        { query: TicketListQuery; page: TicketListResponse | undefined; most: number },
        ReadonlySet<string>
    >({
        source: () => ({
            query: this.query(),
            page: this.shown().page,
            most: this.limitPerRun(),
        }),
        computation: ({ query, page, most }, previous) => {
            const before = previous?.source.query;
            const sameList =
                before &&
                filtersOf(before) === filtersOf(query) &&
                // Changing the size goes back to page 1: that is not turning a page.
                (before.pageSize !== query.pageSize || before.page === query.page);
            if (!sameList) return new Set<string>();
            const kept = page
                ? page.items.map((t) => t.id).filter((id) => previous.value.has(id))
                : [...previous.value];
            return new Set(kept.slice(0, most));
        },
    });
    protected readonly full = computed(() => this.selected().size >= this.limitPerRun());
    /** No AI call is left for now. */
    protected readonly spent = computed(
        () => this.allowance.hasValue() && !this.allowance.value().remaining,
    );
    /** Why the AI cannot take the whole selection right now. */
    protected readonly shortfall = computed(() => {
        if (!this.allowance.hasValue()) return '';
        const { remaining, retryAfterSeconds } = this.allowance.value();
        if (remaining >= this.selected().size) return '';
        if (!remaining) {
            return `No AI calls left. Try again in ${wait(retryAfterSeconds)}.`;
        }
        const calls = remaining === 1 ? 'call' : 'calls';
        return `Only ${remaining} AI ${calls} left: select ${remaining} or fewer, or try again later.`;
    });
    private readonly selecting = computed(() => this.selected().size > 0);

    protected readonly priorities = computed(() => {
        if (!this.overview.hasValue()) return [];
        const counts = this.overview.value().byPriority;
        return [...Priority.options]
            .reverse()
            .map((key) => ({ key, name: labelText(key), count: counts[key] }));
    });
    protected readonly greeting = computed(() => {
        const hour = new Date().getHours();
        const time = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
        const name = this.preferences.profile().name.trim().split(' ')[0];
        return name ? `Good ${time}, ${name}.` : `Good ${time}.`;
    });

    protected readonly confidence = computed<ConfidenceRange>(() => {
        const { confidenceMin: min, confidenceMax: max } = this.query();
        if (min === undefined && max === undefined) return null;
        return { min: min ?? 0, max: max ?? 100 };
    });

    /** Filters set from the widgets or search, shown as removable chips. */
    protected readonly chips = computed(() => {
        const { priority, team, needsYou, q } = this.query();
        return [
            priority && { key: 'priority', text: labelText(priority) },
            team && { key: 'team', text: TEAM_NAMES[team] },
            needsYou && { key: 'needsYou', text: 'Needs you' },
            q && { key: 'q', text: `“${q}”` },
        ].filter((chip) => !!chip);
    });

    protected readonly filtered = computed(() => {
        const { status, category, approvedBy } = this.query();
        return Boolean(
            status || category || approvedBy || this.confidence() || this.chips().length,
        );
    });

    /** The Status menu also lists the approved tickets, while there are any. */
    protected readonly filters = computed(() => {
        const { status, category, approvedBy } = this.query();
        const counts = this.overview.hasValue()
            ? this.overview.value().approved
            : undefined;
        const approvals = APPROVALS.filter(
            ({ by }) => approvedCount(counts, by) || approvedBy === by,
        ).map(({ by, text }) => ({ value: BY + by, text }));
        return [
            {
                key: 'status',
                name: 'Status',
                options: withAll([...STATUS_OPTIONS, ...approvals]),
                value: approvedBy ? BY + approvedBy : status,
            },
            {
                key: 'category',
                name: 'Category',
                options: CATEGORY_OPTIONS,
                value: category,
            },
        ];
    });
    protected readonly sortOptions = SORT_OPTIONS;

    constructor() {
        // The tab bar asks for a view; the page takes it and marks what it shows.
        effect(() => {
            const asked = this.shell.askedView();
            if (!asked) return;
            untracked(() => {
                this.view.set(asked);
                this.shell.askedView.set(null);
            });
        });
        effect(() => {
            this.shell.shownView.set(this.view());
            this.workspace.view = {
                shown: this.view(),
                preferred: this.preferences.settings().view,
            };
        });
        // Once the rows have moved, later changes to the list are ordinary again.
        effect((onCleanup) => {
            if (!this.turn() || !this.tickets.hasValue()) return;
            const timer = setTimeout(() => this.turn.set(null), 700);
            onCleanup(() => clearTimeout(timer));
        });
        // Other tabs and drafts use calls too: ask again as a selection starts.
        effect(() => {
            if (this.selecting()) untracked(() => this.allowance.reload());
        });
        // And once more when the wait for the next call is over.
        effect((onCleanup) => {
            if (!this.spent() || !this.allowance.hasValue()) return;
            const { retryAfterSeconds } = this.allowance.value();
            const timer = setTimeout(
                () => this.allowance.reload(),
                Math.max(1, retryAfterSeconds) * 1000,
            );
            onCleanup(() => clearTimeout(timer));
        });
        this.api.changed.pipe(takeUntilDestroyed()).subscribe(() => {
            this.tickets.reload();
            this.overview.reload();
        });
        const shell = this.shell;
        shell.available.set(true);
        const destroy = inject(DestroyRef);
        destroy.onDestroy(() => shell.available.set(false));
        this.followPointer(this.host, destroy);
        shell.requested.pipe(takeUntilDestroyed()).subscribe((action) => {
            if (action === 'search') this.search();
            else this.touring.set(true);
        });
    }

    /** Changing a filter goes back to the first page. */
    protected apply(key: string, value: string): void {
        this.turn.set(null);
        const change: Record<string, string | null> = {
            [key]: value || null,
            page: null,
        };
        // Status and "approved by" share one menu, so picking one drops the other.
        if (key === 'status') {
            const by = value.startsWith(BY) ? value.slice(BY.length) : null;
            change['status'] = by ? null : value || null;
            change['approvedBy'] = by;
            if (by) change['needsYou'] = null;
        }
        // "Needs you" means not approved, so it never goes with an approval filter.
        if (key === 'needsYou' && value) change['approvedBy'] = null;
        this.navigate(change);
    }

    protected setConfidence(range: ConfidenceRange): void {
        this.turn.set(null);
        this.navigate({
            confidenceMin: range?.min ?? null,
            confidenceMax: range?.max ?? null,
            page: null,
        });
    }

    /** One of the side panel's views: its filter replaces the current ones. */
    protected showOnly(filter: Record<string, string>): void {
        this.turn.set(null);
        this.navigate({
            status: null,
            category: null,
            priority: null,
            team: null,
            needsYou: null,
            approvedBy: null,
            confidenceMin: null,
            confidenceMax: null,
            q: null,
            page: null,
            ...filter,
        });
    }

    /** Removes every filter; the sort and page size stay. */
    protected clearFilters(): void {
        this.turn.set(null);
        this.navigate({
            status: null,
            category: null,
            priority: null,
            team: null,
            needsYou: null,
            approvedBy: null,
            confidenceMin: null,
            confidenceMax: null,
            q: null,
            page: null,
        });
    }

    protected turnPage(page: number): void {
        this.turn.set(page > this.query().page ? 'next' : 'prev');
        this.navigate({ page: page > 1 ? page : null });
        this.showListTop();
    }

    /**
     * Jumps to the top of the list, if it has scrolled out of sight, so the new
     * page is seen sliding in. A smooth scroll is cancelled when the rows swap.
     */
    private showListTop(): void {
        const toolbar = this.host.querySelector('.toolbar');
        if (toolbar && toolbar.getBoundingClientRect().top < 0) {
            toolbar.scrollIntoView?.();
        }
    }

    /** Starts again from the first page; the usual size stays out of the URL. */
    protected setPageSize(size: number): void {
        const { page, pageSize } = this.query();
        // From a later page the rows are all different: that is a page change.
        this.turn.set(page > 1 ? 'prev' : size < pageSize ? 'shrink' : 'grow');
        const usual = this.preferences.settings().pageSize;
        this.navigate({ pageSize: size === usual ? null : size, page: null });
    }

    protected toggleLens(): void {
        this.lens.update((on) => !on);
    }

    protected toggle(id: string): void {
        this.selected.update((before) => {
            const next = new Set(before);
            if (!next.delete(id) && next.size < this.limitPerRun()) next.add(id);
            return next;
        });
    }

    /** Every ticket on screen, as far as the limit goes, or none. */
    protected selectAll(all: boolean): void {
        const items = all ? (this.shown().page?.items ?? []) : [];
        const ids = items.map((t) => t.id).slice(0, this.limitPerRun());
        this.selected.set(new Set(ids));
    }

    protected clearSelection(): void {
        this.selected.set(new Set());
    }

    /**
     * Listens outside Angular's templates, so moving the mouse never re-renders,
     * and does at most one update a frame. Off on slower devices.
     */
    private followPointer(host: HTMLElement, destroy: DestroyRef): void {
        let frame = 0;
        const move = (event: PointerEvent) => {
            if (frame || this.preferences.motion() !== 'full') return;
            frame = requestAnimationFrame(() => {
                frame = 0;
                this.light(event);
            });
        };
        host.addEventListener('pointermove', move, { passive: true });
        destroy.onDestroy(() => {
            host.removeEventListener('pointermove', move);
            cancelAnimationFrame(frame);
        });
    }

    /** Moves the light on the glass card under the pointer. */
    private light(event: PointerEvent): void {
        const card = (event.target as HTMLElement).closest?.<HTMLElement>('.ops-light');
        if (!card) return;
        const box = card.getBoundingClientRect();
        card.style.setProperty('--mx', `${event.clientX - box.left}px`);
        card.style.setProperty('--my', `${event.clientY - box.top}px`);
    }

    /** A click on a widget's empty space opens it; its own controls keep working. */
    protected openFromCard(event: Event, widget: Widget): void {
        const target = event.target as HTMLElement;
        if (!target.closest('button, a, input, label')) this.openWidget(widget);
    }

    protected openWidget(widget: Widget): void {
        if (!this.overview.hasValue()) return;
        this.dialog
            .open<WidgetDetail, WidgetData, WidgetPick>(WidgetDetail, {
                data: { widget, overview: this.overview.value() },
                width: 'min(640px, 94vw)',
                ariaLabel: 'Widget details',
            })
            .afterClosed()
            .subscribe((pick) => {
                if (!pick) return;
                if ('team' in pick) this.apply('team', pick.team);
                else this.openTicket(pick.ticketId);
            });
    }

    protected engage(): void {
        this.run(this.api.engage(this.limit() / 100), ({ ticketIds }) => {
            const message = `Autopilot approved ${count(ticketIds.length)}`;
            this.notify(message, ticketIds.length ? () => this.undo(ticketIds) : null);
        });
    }

    /** One ticket at a time, to stay inside the free tier's rate limit. */
    protected classify(ids: string[]): void {
        if (this.triaging()) return;
        if (!ids.length) return this.notify('Every ticket already has labels');
        this.busy.set(true);
        this.batch.set({ done: 0, total: ids.length });
        let done = 0;
        this.batchRun = from(ids)
            .pipe(concatMap((id) => this.api.classify(id)))
            .subscribe({
                next: (ticket) => {
                    this.batch.set({ done: ++done, total: ids.length });
                    this.showLabels(ticket);
                },
                error: (error: unknown) => {
                    this.busy.set(false);
                    const message = errorMessage(error);
                    this.batch.set({ done, total: ids.length, error: message });
                    this.tickets.reload();
                    this.overview.reload();
                    this.allowance.reload();
                },
                complete: () => {
                    this.allowance.reload();
                    this.busy.set(false);
                    this.batch.set(null);
                    this.notify(`AI labelled ${count(done)}`);
                },
            });
    }

    /** Asks for no more tickets; those already labelled stay. */
    protected stopTriage(): void {
        const batch = this.batch();
        if (!batch || !this.triaging()) return;
        this.batchRun?.unsubscribe();
        this.busy.set(false);
        this.batch.set({ ...batch, stopped: true });
        this.refresh();
        // The call in flight may still finish on the server, so look once more.
        setTimeout(() => this.refresh(), 4000);
    }

    private refresh(): void {
        this.tickets.reload();
        this.overview.reload();
        this.allowance.reload();
    }

    /** Puts a ticket's new labels on screen at once, ahead of the reload. */
    private showLabels({ id, status, triage }: TicketDetail): void {
        if (this.tickets.hasValue()) {
            this.tickets.update(
                (list) =>
                    list && {
                        ...list,
                        items: list.items.map((item) =>
                            item.id === id ? { ...item, status, triage } : item,
                        ),
                    },
            );
            this.tickets.reload();
        }
        this.justTriaged.update((ids) => new Set(ids).add(id));
        setTimeout(() => {
            this.justTriaged.update((ids) => {
                const next = new Set(ids);
                next.delete(id);
                return next;
            });
        }, 1800);
    }

    protected labelNext(): void {
        this.classify(this.overview.value()?.nextUnlabelled ?? []);
    }

    protected classifySelected(): void {
        const ids = [...this.selected()];
        this.clearSelection();
        this.classify(ids);
    }

    protected approveSelected(): void {
        const ids = (this.tickets.value()?.items ?? [])
            .filter((t) => this.selected().has(t.id) && t.triage && !t.triage.approvedBy)
            .map((t) => t.id);
        this.clearSelection();
        this.batch.set(null);
        if (!ids.length) return this.notify('Nothing selected is waiting for approval');
        this.run(
            from(ids).pipe(
                concatMap((id) => this.api.approve(id)),
                toArray(),
            ),
            () => {
                this.notify(`Approved ${count(ids.length)}`, () => this.undo(ids));
            },
        );
    }

    protected edit({ ticket, key, value }: LabelEdit, quiet = false): void {
        const before = ticket.triage;
        if (!before) {
            this.openTicket(ticket.id);
            return this.notify('No labels yet: run AI triage or choose all four');
        }
        if (before[key] === value) return;
        const set = (to: string) =>
            this.api.correct(ticket.id, { [key]: to } as TriageCorrection);
        this.run(
            set(value),
            () =>
                this.notify(`${labelText(key)} set to ${valueText(key, value)}`, () =>
                    this.run(set(before[key]), () => null),
                ),
            quiet,
        );
    }

    protected move({ ticketId, team }: TeamMove): void {
        const ticket = this.tickets.value()?.items.find((t) => t.id === ticketId);
        if (ticket) this.edit({ ticket, key: 'team', value: team }, true);
    }

    protected openDashboard(): void {
        void this.router.navigate(['/dashboard']);
    }

    protected search(): void {
        if (this.dialog.openDialogs.length) return;
        this.dialog
            .open<CommandPalette, void, Command>(CommandPalette, {
                width: 'min(560px, 94vw)',
                position: { top: '12vh' },
                ariaLabel: 'Search and commands',
            })
            .afterClosed()
            .subscribe((command) => {
                if (command) this.perform(command);
            });
    }

    /** As it was left, unless the preference has changed since. */
    private lastView(): 'list' | 'board' {
        const preferred = this.preferences.settings().view;
        const last = this.workspace.view;
        return last?.preferred === preferred ? last.shown : preferred;
    }

    protected shortcut(event: KeyboardEvent): void {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
            event.preventDefault();
            this.search();
        }
    }

    private perform(command: Command): void {
        switch (command.action) {
            case 'open':
                return this.openTicket(command.ticketId);
            case 'filter':
                return this.apply('q', command.q);
            case 'engage':
                return this.engage();
            case 'label':
                return this.labelNext();
            case 'settings':
                void this.router.navigate(['/settings']);
                return;
            case 'dashboard':
                return this.openDashboard();
            case 'theme':
                return this.theme.toggle();
            case 'tour':
                return this.touring.set(true);
            default:
                this.view.set(command.action);
        }
    }

    protected openTicket(ticketId: string): void {
        void this.router.navigate(['tickets', ticketId], {
            relativeTo: this.route,
            queryParamsHandling: 'preserve',
        });
    }

    private undo(ticketIds: string[]): void {
        this.run(this.api.undoApprovals(ticketIds), () => this.notify('Undone'));
    }

    private run<T>(
        request: Observable<T>,
        then: (result: T) => void,
        quiet = false,
    ): void {
        if (!quiet) this.busy.set(true);
        request.subscribe({
            next: (result) => {
                this.busy.set(false);
                then(result);
            },
            error: (error: unknown) => {
                this.busy.set(false);
                this.notify(errorMessage(error));
                // Part of a batch may have gone through.
                this.tickets.reload();
                this.overview.reload();
            },
        });
    }

    private notify(message: string, undo: (() => void) | null = null): void {
        const ref = this.snackBar.open(message, undo ? 'Undo' : 'OK', {
            duration: 6000,
            verticalPosition: 'top',
            panelClass: 'ops-island',
        });
        if (undo) ref.onAction().subscribe(undo);
    }

    private navigate(queryParams: Record<string, string | number | null>): void {
        void this.router.navigate([], {
            relativeTo: this.route,
            queryParams,
            queryParamsHandling: 'merge',
        });
    }
}
