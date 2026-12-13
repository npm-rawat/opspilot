import {
    HttpErrorResponse,
    type HttpInterceptorFn,
    HttpResponse,
} from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { finalize, tap } from 'rxjs';
import { API_URL } from './session';

/** A request still pending after this long, on a sleeping server, is a cold start. */
const SLOW_MS = 4_000;
/** Render's free web service sleeps after 15 idle minutes. */
const SLEEP_AFTER_MS = 14 * 60_000;

/** Tracks whether the API is probably waking up, so the app can say why it is slow. */
@Injectable({ providedIn: 'root' })
export class ServerWake {
    private readonly slow = signal(0);
    private lastResponseAt = 0;

    readonly waking = computed(() => this.slow() > 0);

    /** Call when a request starts; call the result when it ends. */
    watch(): () => void {
        // A server that answered recently is awake: slowness then is something else.
        if (Date.now() - this.lastResponseAt < SLEEP_AFTER_MS) return () => undefined;
        let counted = false;
        const timer = setTimeout(() => {
            counted = true;
            this.slow.update((count) => count + 1);
        }, SLOW_MS);
        return () => {
            clearTimeout(timer);
            if (counted) this.slow.update((count) => count - 1);
            counted = false;
        };
    }

    answered(): void {
        this.lastResponseAt = Date.now();
    }
}

export const serverWakeInterceptor: HttpInterceptorFn = (request, next) => {
    if (!request.url.startsWith(inject(API_URL))) return next(request);

    const wake = inject(ServerWake);
    const done = wake.watch();
    return next(request).pipe(
        tap({
            next: (event) => {
                if (event instanceof HttpResponse) wake.answered();
            },
            // An error below 500 came from the API itself, so it is awake.
            error: (error: unknown) => {
                if (
                    error instanceof HttpErrorResponse &&
                    error.status > 0 &&
                    error.status < 500
                ) {
                    wake.answered();
                }
            },
        }),
        finalize(done),
    );
};
