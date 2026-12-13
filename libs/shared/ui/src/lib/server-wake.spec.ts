import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import {
    HttpTestingController,
    provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ServerWake, serverWakeInterceptor } from './server-wake';

describe('serverWakeInterceptor', () => {
    function setup() {
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(withInterceptors([serverWakeInterceptor])),
                provideHttpClientTesting(),
            ],
        });
        return {
            http: TestBed.inject(HttpClient),
            backend: TestBed.inject(HttpTestingController),
            wake: TestBed.inject(ServerWake),
        };
    }

    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('reports a slow first request until it is answered', () => {
        const { http, backend, wake } = setup();
        http.get('/api/v1/health').subscribe();
        expect(wake.waking()).toBe(false);
        vi.advanceTimersByTime(4_000);
        expect(wake.waking()).toBe(true);
        backend.expectOne('/api/v1/health').flush({});
        expect(wake.waking()).toBe(false);
    });

    it('stays quiet for slow requests to an awake server, until it can sleep again', () => {
        const { http, backend, wake } = setup();
        http.get('/api/v1/health').subscribe();
        backend.expectOne('/api/v1/health').flush({});

        http.get('/api/v1/tickets').subscribe();
        vi.advanceTimersByTime(10_000);
        expect(wake.waking()).toBe(false);
        backend.expectOne('/api/v1/tickets').flush({});

        vi.advanceTimersByTime(15 * 60_000);
        http.get('/api/v1/tickets').subscribe();
        vi.advanceTimersByTime(4_000);
        expect(wake.waking()).toBe(true);
    });

    it('ignores requests that are not for the API', () => {
        const { http, wake } = setup();
        http.get('/assets/logo.svg').subscribe();
        vi.advanceTimersByTime(10_000);
        expect(wake.waking()).toBe(false);
    });
});
