import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { Observable } from 'rxjs';
import { ServerWake } from './server-wake';
import { Session } from './session';

/**
 * Server-sent events over `fetch`, which unlike `EventSource` can POST and send the
 * token. Unsubscribing closes the request. Refusals arrive as `HttpErrorResponse`,
 * so they read like those of any other call.
 */
@Injectable({ providedIn: 'root' })
export class SseClient {
    private readonly session = inject(Session);
    private readonly router = inject(Router);
    private readonly wake = inject(ServerWake);

    /** Emits the JSON of each event. */
    post<T>(url: string): Observable<T> {
        return new Observable<T>((subscriber) => {
            const abort = new AbortController();
            const done = this.wake.watch();
            const token = this.session.token();

            const read = async () => {
                const response = await fetch(url, {
                    method: 'POST',
                    headers: token ? { authorization: `Bearer ${token}` } : {},
                    signal: abort.signal,
                });
                done();
                if (response.status < 500) this.wake.answered();
                if (!response.ok || !response.body) throw await this.refusal(response);

                const reader = response.body.getReader();
                const decoder = new TextDecoder();
                let buffer = '';
                for (;;) {
                    const chunk = await reader.read();
                    if (chunk.done) break;
                    buffer += decoder.decode(chunk.value, { stream: true });
                    const events = buffer.split('\n\n');
                    buffer = events.pop() ?? '';
                    for (const event of events) {
                        if (!event.startsWith('data:')) continue;
                        subscriber.next(JSON.parse(event.slice('data:'.length)) as T);
                    }
                }
                subscriber.complete();
            };

            read().catch((error: unknown) => {
                if (abort.signal.aborted) return;
                subscriber.error(
                    error instanceof HttpErrorResponse
                        ? error
                        : new HttpErrorResponse({ status: 0, error }),
                );
            });
            return () => {
                done();
                abort.abort();
            };
        });
    }

    private async refusal(response: Response): Promise<HttpErrorResponse> {
        if (response.status === 401) {
            this.session.signOut();
            void this.router.navigate(['/login'], {
                queryParams: { returnUrl: this.router.url },
            });
        }
        const error: unknown = await response.json().catch(() => null);
        return new HttpErrorResponse({ status: response.status, error });
    }
}
