import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import {
    Avatar,
    Icon,
    Preferences,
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

    protected signOut(): void {
        this.session.signOut();
        void this.router.navigate(['/login']);
    }
}
