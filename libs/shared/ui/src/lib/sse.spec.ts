import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from './auth';
import { SseClient } from './sse';

describe('SseClient', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('passes on the message of a refused stream', async () => {
        const message = 'Too many AI requests from your network. Try again in 2 hours.';
        const body = { code: 'rate_limited', message, requestId: 'r1' };
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => new Response(JSON.stringify(body), { status: 429 })),
        );
        TestBed.configureTestingModule({
            providers: [provideRouter([]), provideHttpClient()],
        });

        const error = await firstValueFrom(
            TestBed.inject(SseClient).post('/api/v1/tickets/1/drafts/stream'),
        ).catch((refusal: unknown) => refusal);

        expect(error).toMatchObject({ status: 429 });
        expect(errorMessage(error)).toBe(message);
    });
});
