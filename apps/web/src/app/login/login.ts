import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { Router } from '@angular/router';
import type { Role } from '@opspilot/shared/contracts';
import { errorMessage, Session } from '@opspilot/shared/ui';

@Component({
    selector: 'ops-login',
    imports: [MatButtonModule],
    template: `
        <section class="card ops-glass">
            <h1>Sign in</h1>
            <p>Pick a demo account. No password is needed.</p>
            <p>All data here is synthetic. Do not enter real data.</p>
            <div class="actions">
                <button
                    matButton="filled"
                    type="button"
                    [disabled]="busy()"
                    (click)="enter('agent')"
                >
                    Continue as Agent
                </button>
                <button
                    matButton="outlined"
                    type="button"
                    [disabled]="busy()"
                    (click)="enter('admin')"
                >
                    Continue as Admin
                </button>
            </div>
            @if (error()) {
                <p class="error" role="alert">{{ error() }}</p>
            }
        </section>
    `,
    styles: `
        .card {
            max-width: 420px;
            margin: 40px auto;
            padding: 8px 28px 28px;
        }

        .actions {
            display: flex;
            flex-wrap: wrap;
            gap: 12px;
        }

        .error {
            color: var(--mat-sys-error);
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Login {
    private readonly session = inject(Session);
    private readonly router = inject(Router);

    /** Bound from the query string. */
    readonly returnUrl = input<string>();

    protected readonly busy = signal(false);
    protected readonly error = signal('');

    protected enter(role: Role): void {
        this.busy.set(true);
        this.error.set('');
        this.session.signIn(role).subscribe({
            next: () => void this.router.navigateByUrl(this.returnUrl() || '/triage'),
            error: (error: unknown) => {
                this.error.set(errorMessage(error));
                this.busy.set(false);
            },
        });
    }
}
