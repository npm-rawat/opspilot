import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, InjectionToken, signal } from '@angular/core';
import type { DemoLoginResponse, Role } from '@opspilot/shared/contracts';
import { type Observable, tap } from 'rxjs';

/**
 * Base URL of the API. Locally the dev server proxies the default path; a deployment
 * writes its API's URL into the `ops-api-url` meta tag of `index.html` after the build.
 */
export const API_URL = new InjectionToken<string>('API_URL', {
    providedIn: 'root',
    factory: () =>
        document.querySelector<HTMLMetaElement>('meta[name="ops-api-url"]')?.content ||
        '/api/v1',
});

const STORAGE_KEY = 'ops.session';

function restore(): DemoLoginResponse | null {
    try {
        const stored = JSON.parse(
            sessionStorage.getItem(STORAGE_KEY) ?? 'null',
        ) as DemoLoginResponse | null;
        return stored && Date.parse(stored.expiresAt) > Date.now() ? stored : null;
    } catch {
        return null;
    }
}

/** The signed-in demo user. Kept for the browser tab only. */
@Injectable({ providedIn: 'root' })
export class Session {
    private readonly http = inject(HttpClient);
    private readonly apiUrl = inject(API_URL);
    private readonly current = signal(restore());

    readonly user = computed(() => this.current()?.user ?? null);
    readonly expiresAt = computed(() => this.current()?.expiresAt ?? null);

    /** Null when signed out or expired. */
    token(): string | null {
        const session = this.current();
        return session && Date.parse(session.expiresAt) > Date.now()
            ? session.token
            : null;
    }

    signIn(role: Role): Observable<DemoLoginResponse> {
        return this.http
            .post<DemoLoginResponse>(`${this.apiUrl}/auth/demo`, { role })
            .pipe(
                tap((session) => {
                    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
                    this.current.set(session);
                }),
            );
    }

    signOut(): void {
        sessionStorage.removeItem(STORAGE_KEY);
        this.current.set(null);
    }
}
