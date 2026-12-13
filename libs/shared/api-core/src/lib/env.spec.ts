import { loadEnv } from './env';

describe('loadEnv', () => {
    it('applies defaults, also for empty values', () => {
        expect(loadEnv({ PORT: '', JWT_SECRET: '' })).toMatchObject({
            PORT: 3000,
            LOG_LEVEL: 'info',
            JWT_TTL_SECONDS: 7200,
        });
    });

    it('reduces WEB_ORIGIN to an origin', () => {
        expect(loadEnv({ WEB_ORIGIN: 'https://ops.example.com/' }).WEB_ORIGIN).toBe(
            'https://ops.example.com',
        );
    });

    it('rejects invalid values', () => {
        expect(() => loadEnv({ PORT: 'abc' })).toThrow(/PORT/);
        expect(() => loadEnv({ JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
    });

    it('generates a throwaway secret only outside production', () => {
        expect(loadEnv({}).JWT_SECRET).toHaveLength(64);
        expect(() => loadEnv({ NODE_ENV: 'production' })).toThrow(
            /DATABASE_URL[\s\S]*JWT_SECRET/,
        );
    });
});
