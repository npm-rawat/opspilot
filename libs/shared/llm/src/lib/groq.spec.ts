import { createProvider } from './factory';
import { GroqProvider } from './groq';

const provider = (response: Response, seen: RequestInit[] = []) =>
    new GroqProvider({
        apiKey: 'test-key',
        model: 'openai/gpt-oss-120b',
        fetch: async (_url, init) => {
            seen.push(init ?? {});
            return response;
        },
    });

const completion = (content: string) =>
    Response.json({
        choices: [{ message: { content } }],
        usage: { prompt_tokens: 12, completion_tokens: 34 },
    });

describe('GroqProvider', () => {
    const request = { system: 's', user: 'u', reasoningEffort: 'low' as const };

    it('sends a strict schema and returns parsed JSON with usage', async () => {
        const seen: RequestInit[] = [];
        const result = await provider(completion('{"a":1}'), seen).generateJson(request, {
            type: 'object',
        });

        expect(result.data).toEqual({ a: 1 });
        expect(result.usage).toEqual({ inputTokens: 12, outputTokens: 34 });
        const body = JSON.parse(String(seen[0].body));
        expect(body.response_format.json_schema.strict).toBe(true);
        expect(body.reasoning_effort).toBe('low');
    });

    it('reports a rate limit with its Retry-After', async () => {
        const response = Response.json(
            { error: { message: 'slow down' } },
            { status: 429, headers: { 'retry-after': '7' } },
        );
        await expect(provider(response).generateJson(request, {})).rejects.toMatchObject({
            kind: 'rate_limited',
            details: { retryAfterMs: 7000 },
        });
    });

    it('reports non-JSON output as invalid', async () => {
        await expect(
            provider(completion('sorry')).generateJson(request, {}),
        ).rejects.toMatchObject({ kind: 'invalid' });
    });
});

describe('createProvider', () => {
    it('builds the provider named in the config value', () => {
        const built = createProvider('groq:openai/gpt-oss-20b', { GROQ_API_KEY: 'k' });
        expect(built).toMatchObject({ id: 'groq', model: 'openai/gpt-oss-20b' });
    });

    it('rejects a missing key, an unknown provider and a bad value', () => {
        expect(() => createProvider('groq:m', {})).toThrow(/GROQ_API_KEY/);
        expect(() => createProvider('other:m', {})).toThrow(/Unknown/);
        expect(() => createProvider('groq', {})).toThrow(/provider:model/);
    });
});
