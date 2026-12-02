import { HealthResponse } from './health';

describe('HealthResponse', () => {
    const payload = {
        status: 'ok',
        uptimeSeconds: 1,
        timestamp: '2026-12-03T00:00:00.000Z',
    };

    it('accepts a valid payload', () => {
        expect(HealthResponse.parse(payload)).toEqual(payload);
    });

    it('rejects an unknown status', () => {
        expect(HealthResponse.safeParse({ ...payload, status: 'down' }).success).toBe(
            false,
        );
    });
});
