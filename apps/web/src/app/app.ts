import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import {
    API_URL,
    Avatar,
    Icon,
    Preferences,
    ServerWake,
    Session,
    ShellActions,
    Theme,
} from '@opspilot/shared/ui';
import { moduleManifests } from './module-manifests';

@Component({
    selector: 'ops-root',
    imports: [RouterLink, RouterLinkActive, RouterOutlet, Avatar, Icon],
    templateUrl: './app.html',
    styleUrl: './app.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
    private readonly router = inject(Router);
    private readonly session = inject(Session);

    protected readonly theme = inject(Theme);
    protected readonly shell = inject(ShellActions);
    protected readonly modules = moduleManifests;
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

    protected signOut(): void {
        this.session.signOut();
        void this.router.navigate(['/login']);
    }
}
