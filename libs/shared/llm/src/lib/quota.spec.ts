import { parseLimits, quota } from './quota';

describe('quota', () => {
    const limits = parseLimits('groq:a=100/8000,gemini:b=500/');
    const routes = [
        { task: 'classify', provider: 'gemini', model: 'b', fallback: false },
        { task: 'draft', provider: 'groq', model: 'a', fallback: false },
        { task: 'draft', provider: 'gemini', model: 'b', fallback: true },
    ];

    it('reads limits, with tokens optional', () => {
        expect(limits.get('gemini:b')).toEqual({ requests: 500, tokens: null });
        expect(parseLimits('')).toEqual(new Map());
    });

    it('counts each model once and never exceeds the app cap', () => {
        const spent = [{ provider: 'groq', model: 'a', requests: 40, tokens: 100 }];
        const result = quota(new Date(0), routes, spent, limits, 90);
        expect(result.app).toEqual({ used: 40, limit: 90 });
        expect(result.models.map((m) => [m.model, m.remaining, m.tasks.length])).toEqual([
            ['b', 50, 2],
            ['a', 50, 1],
        ]);
    });

    it('has nothing left once the tokens are spent', () => {
        const spent = [{ provider: 'groq', model: 'a', requests: 1, tokens: 8000 }];
        const [, groq] = quota(new Date(0), routes, spent, limits, 300).models;
        expect(groq.remaining).toBe(0);
    });
});
