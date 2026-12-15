import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import {
    API_URL,
    Avatar,
    Icon,
    type IconName,
    Preferences,
    ServerWake,
    Session,
    ShellActions,
    Theme,
    type TicketView,
} from '@opspilot/shared/ui';
import { TRIAGE_MODULE_ID } from '@opspilot/triage/contracts/module-id';
import { filter, map } from 'rxjs';
import { moduleManifests } from './module-manifests';

interface Tab {
    title: string;
    path: string;
    icon: IconName;
    view?: TicketView;
}

/** One tab a module; the tickets module has two, its list and its board. */
const TABS: readonly Tab[] = [
    ...moduleManifests.flatMap((module): Tab[] => {
        const path = `/${module.id}`;
        return module.id === TRIAGE_MODULE_ID
            ? [
                  { title: 'Tickets', path, icon: 'list', view: 'list' },
                  { title: 'Board', path, icon: 'board', view: 'board' },
              ]
            : [{ title: module.title, path, icon: 'chart' }];
    }),
    { title: 'Settings', path: '/settings', icon: 'gear' },
];

@Component({
    selector: 'ops-root',
    imports: [RouterLink, RouterOutlet, Avatar, Icon],
    templateUrl: './app.html',
    styleUrl: './app.scss',
    host: { '[class.signed-in]': '!!user()' },
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
    private readonly router = inject(Router);
    private readonly session = inject(Session);

    protected readonly theme = inject(Theme);
    protected readonly shell = inject(ShellActions);
    protected readonly tabs = TABS;
    private readonly url = toSignal(
        this.router.events.pipe(
            filter((event) => event instanceof NavigationEnd),
            map((event) => event.urlAfterRedirects),
        ),
        { initialValue: this.router.url },
    );
    /** The tab of the page on show; on the tickets page, of its view too. */
    protected readonly current = computed(() => {
        const path = this.url().split(/[?#]/)[0];
        return TABS.find(
            (tab) =>
                (path === tab.path || path.startsWith(`${tab.path}/`)) &&
                (!tab.view || tab.view === this.shell.shownView()),
        );
    });
    /** Applies the saved animation level from the first screen. */
    protected readonly preferences = inject(Preferences);
    protected readonly user = this.session.user;
    protected readonly waking = inject(ServerWake).waking;

    constructor() {
        // Wakes a sleeping API while the person is still reading the first screen.
        inject(HttpClient)
            .get(`${inject(API_URL)}/health`)
            .subscribe({ error: () => undefined });
    }

    /** The command palette lives on the tickets page: go there first if need be. */
    protected async search(): Promise<void> {
        if (!this.shell.available()) {
            await this.router.navigate(['/', TRIAGE_MODULE_ID]);
        }
        this.shell.request('search');
    }

    protected signOut(): void {
        this.session.signOut();
        void this.router.navigate(['/login']);
    }
}
