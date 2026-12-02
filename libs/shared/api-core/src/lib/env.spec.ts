import { loadEnv } from './env';

describe('loadEnv', () => {
    it('applies defaults, also for empty values', () => {
        expect(loadEnv({ PORT: '' })).toMatchObject({
            PORT: 3000,
            LOG_LEVEL: 'info',
        });
    });

    it('rejects invalid values', () => {
        expect(() => loadEnv({ PORT: 'abc' })).toThrow(/PORT/);
    });
});
