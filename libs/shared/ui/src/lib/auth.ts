import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { API_URL, Session } from './session';

/** Sends the token to the API, and returns to sign-in when the API rejects it. */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
    const session = inject(Session);
    const router = inject(Router);
    const token = session.token();
    if (!token || !request.url.startsWith(inject(API_URL))) return next(request);

    return next(request.clone({ setHeaders: { authorization: `Bearer ${token}` } })).pipe(
        catchError((error: unknown) => {
            if (error instanceof HttpErrorResponse && error.status === 401) {
                session.signOut();
                void router.navigate(['/login'], {
                    queryParams: { returnUrl: router.url },
                });
            }
            return throwError(() => error);
        }),
    );
};

export const signedIn: CanActivateFn = (_route, state) =>
    inject(Session).token() !== null ||
    inject(Router).createUrlTree(['/login'], {
        queryParams: { returnUrl: state.url },
    });

/** The API's own message when it sent one. */
export function errorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
        const body = error.error as { message?: unknown } | null;
        if (typeof body?.message === 'string') return body.message;
        if (error.status === 0 || error.status >= 500) {
            return 'The server cannot be reached. Check that the API is running.';
        }
    }
    return 'Something went wrong. Please try again.';
}
