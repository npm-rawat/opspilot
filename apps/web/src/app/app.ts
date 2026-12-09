import { BreakpointObserver } from '@angular/cdk/layout';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Session } from '@opspilot/shared/ui';
import { map } from 'rxjs';
import { moduleManifests } from './module-manifests';

const NARROW = '(max-width: 767.98px)';

@Component({
    selector: 'ops-root',
    imports: [
        RouterLink,
        RouterLinkActive,
        RouterOutlet,
        MatButtonModule,
        MatIconModule,
        MatListModule,
        MatSidenavModule,
        MatToolbarModule,
    ],
    templateUrl: './app.html',
    styleUrl: './app.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
    private readonly breakpoints = inject(BreakpointObserver);

    private readonly router = inject(Router);
    private readonly session = inject(Session);

    protected readonly modules = moduleManifests;
    protected readonly user = this.session.user;
    protected readonly isNarrow = toSignal(
        this.breakpoints.observe(NARROW).pipe(map((state) => state.matches)),
        { initialValue: this.breakpoints.isMatched(NARROW) },
    );

    protected signOut(): void {
        this.session.signOut();
        void this.router.navigate(['/login']);
    }
}
