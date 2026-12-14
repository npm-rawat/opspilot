import { createProviderChain } from './factory';
import { GeminiProvider } from './gemini';

const provider = (response: Response, seen: [string, RequestInit][] = []) =>
    new GeminiProvider({
        apiKey: 'test-key',
        model: 'gemini-3.5-flash-lite',
        fetch: async (url, init) => {
            seen.push([String(url), init ?? {}]);
            return response;
        },
    });

const generation = (text: string, finishReason = 'STOP') =>
    Response.json({
        candidates: [
            {
                content: { parts: [{ text: 'hmm', thought: true }, { text }] },
                finishReason,
            },
        ],
        usageMetadata: {
            promptTokenCount: 12,
            candidatesTokenCount: 30,
            thoughtsTokenCount: 4,
        },
    });

describe('GeminiProvider', () => {
    const request = { system: 's', user: 'u', reasoningEffort: 'low' as const };

    it('asks for schema output and returns parsed JSON with usage', async () => {
        const seen: [string, RequestInit][] = [];
        const result = await provider(generation('{"a":1}'), seen).generateJson(request, {
            type: 'object',
        });

        expect(result.data).toEqual({ a: 1 });
        expect(result.usage).toEqual({ inputTokens: 12, outputTokens: 34 });
        const [url, init] = seen[0];
        expect(url).toMatch(/models\/gemini-3\.5-flash-lite:generateContent$/);
        expect(init.headers).toMatchObject({ 'x-goog-api-key': 'test-key' });
        const body = JSON.parse(String(init.body));
        expect(body.generationConfig.responseJsonSchema).toEqual({ type: 'object' });
        expect(body.systemInstruction.parts[0].text).toBe('s');
    });

    it('treats a cut-off answer as invalid', async () => {
        await expect(
            provider(generation('{"a":', 'MAX_TOKENS')).generateJson(request, {}),
        ).rejects.toMatchObject({ kind: 'invalid' });
    });

    it('reads the retry delay of a rate limit from the body', async () => {
        const response = Response.json(
            { error: { message: 'quota', details: [{ retryDelay: '31s' }] } },
            { status: 429 },
        );
        await expect(provider(response).generateJson(request, {})).rejects.toMatchObject({
            kind: 'rate_limited',
            details: { retryAfterMs: 31_000 },
        });
    });
});

describe('createProviderChain', () => {
    const specs = 'gemini:gemini-3.5-flash-lite, groq:openai/gpt-oss-20b';

    it('keeps the configured order', () => {
        const chain = createProviderChain(specs, {
            GEMINI_API_KEY: 'a',
            GROQ_API_KEY: 'b',
        });
        expect(chain.map((p) => p.id)).toEqual(['gemini', 'groq']);
    });

    it('skips a provider without a key and reports it', () => {
        const skipped: string[] = [];
        const chain = createProviderChain(specs, { GROQ_API_KEY: 'b' }, (spec) =>
            skipped.push(spec),
        );
        expect(chain.map((p) => p.id)).toEqual(['groq']);
        expect(skipped).toEqual(['gemini:gemini-3.5-flash-lite']);
    });

    it('still rejects a misspelt provider', () => {
        expect(() => createProviderChain('gemni:x', {})).toThrow(/Unknown/);
    });
});

describe('GeminiProvider.streamText', () => {
    it('yields the answer without thoughts, then the usage', async () => {
        const events = [
            { candidates: [{ content: { parts: [{ text: 'hm', thought: true }] } }] },
            { candidates: [{ content: { parts: [{ text: 'Hello' }] } }] },
            {
                candidates: [{ finishReason: 'STOP' }],
                usageMetadata: {
                    promptTokenCount: 5,
                    candidatesTokenCount: 1,
                    thoughtsTokenCount: 2,
                },
            },
        ];
        const body = events.map((e) => `data: ${JSON.stringify(e)}\r\n\r\n`).join('');
        let url = '';
        const gemini = new GeminiProvider({
            apiKey: 'test-key',
            model: 'm',
            fetch: async (input) => {
                url = String(input);
                return new Response(body);
            },
        });

        const chunks = [];
        for await (const chunk of gemini.streamText({ system: 's', user: 'u' })) {
            chunks.push(chunk);
        }

        expect(url).toContain('models/m:streamGenerateContent?alt=sse');
        expect(chunks).toEqual([
            { text: 'Hello' },
            { text: '', usage: { inputTokens: 5, outputTokens: 3 } },
        ]);
    });
});
