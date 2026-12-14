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

const stream = (...events: object[]) =>
    new Response(
        [...events.map((e) => `data: ${JSON.stringify(e)}`), 'data: [DONE]', ''].join(
            '\n\n',
        ),
    );

const collect = async (chunks: AsyncIterable<unknown>) => {
    const all: unknown[] = [];
    for await (const chunk of chunks) all.push(chunk);
    return all;
};

describe('GroqProvider.streamText', () => {
    const request = { system: 's', user: 'u' };
    const piece = (content: string, finish_reason: string | null = null) => ({
        choices: [{ delta: { content }, finish_reason }],
    });

    it('yields the text, then the usage Groq reports', async () => {
        const seen: RequestInit[] = [];
        const response = stream(piece('Hi '), piece('there', 'stop'), {
            choices: [],
            x_groq: { usage: { prompt_tokens: 3, completion_tokens: 4 } },
        });
        expect(await collect(provider(response, seen).streamText(request))).toEqual([
            { text: 'Hi ' },
            { text: 'there' },
            { text: '', usage: { inputTokens: 3, outputTokens: 4 } },
        ]);
        expect(JSON.parse(String(seen[0].body))).toMatchObject({ stream: true });
    });

    it('fails when the answer is cut off or the stream just ends', async () => {
        await expect(
            collect(provider(stream(piece('Hi', 'length'))).streamText(request)),
        ).rejects.toMatchObject({ kind: 'invalid' });
        await expect(
            collect(provider(stream(piece('Hi'))).streamText(request)),
        ).rejects.toMatchObject({ kind: 'error' });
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
