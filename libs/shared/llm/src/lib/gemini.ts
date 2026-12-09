import { z } from 'zod';
import { LlmError } from './errors';
import { parseModelJson, postJson } from './http';
import type { LlmProvider, LlmRequest, LlmResult } from './types';

const DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

const Generation = z.object({
    candidates: z
        .array(
            z.object({
                content: z
                    .object({
                        parts: z
                            .array(
                                z.object({
                                    text: z.string().optional(),
                                    thought: z.boolean().optional(),
                                }),
                            )
                            .optional(),
                    })
                    .optional(),
                finishReason: z.string().optional(),
            }),
        )
        .min(1),
    usageMetadata: z.object({
        promptTokenCount: z.number().default(0),
        candidatesTokenCount: z.number().default(0),
        thoughtsTokenCount: z.number().default(0),
    }),
});

export interface GeminiOptions {
    apiKey: string;
    model: string;
    baseUrl?: string;
    fetch?: typeof fetch;
}

/** The Gemini `generateContent` REST API, using JSON-schema output. */
export class GeminiProvider implements LlmProvider {
    readonly id = 'gemini';
    readonly model: string;

    constructor(private readonly options: GeminiOptions) {
        this.model = options.model;
    }

    async generateJson(req: LlmRequest, jsonSchema: object): Promise<LlmResult<unknown>> {
        const started = Date.now();
        const body = {
            systemInstruction: { parts: [{ text: req.system }] },
            contents: [{ role: 'user', parts: [{ text: req.user }] }],
            generationConfig: {
                temperature: req.temperature,
                maxOutputTokens: req.maxOutputTokens,
                responseMimeType: 'application/json',
                responseJsonSchema: jsonSchema,
                ...(req.reasoningEffort && {
                    thinkingConfig: { thinkingLevel: req.reasoningEffort },
                }),
            },
        };

        const response = await postJson(
            `${this.options.baseUrl ?? DEFAULT_BASE_URL}/models/${this.model}:generateContent`,
            // The key goes in a header so it never appears in a logged URL.
            { 'x-goog-api-key': this.options.apiKey },
            body,
            req.timeoutMs ?? 60_000,
            this.options.fetch,
        );
        if (!response.ok) throw await toError(response);

        const parsed = Generation.safeParse(await response.json().catch(() => null));
        if (!parsed.success) {
            throw new LlmError('error', 'Unexpected response shape from Gemini');
        }
        const [candidate] = parsed.data.candidates;
        if (candidate.finishReason && candidate.finishReason !== 'STOP') {
            throw new LlmError(
                'invalid',
                `Gemini stopped early: ${candidate.finishReason}`,
            );
        }
        const text = (candidate.content?.parts ?? [])
            .filter((part) => !part.thought)
            .map((part) => part.text ?? '')
            .join('');
        const usage = parsed.data.usageMetadata;
        return {
            data: parseModelJson(text),
            provider: this.id,
            model: this.model,
            usage: {
                inputTokens: usage.promptTokenCount,
                // Thinking tokens are billed as output.
                outputTokens: usage.candidatesTokenCount + usage.thoughtsTokenCount,
            },
            latencyMs: Date.now() - started,
        };
    }
}

const ErrorBody = z.object({
    error: z.object({
        message: z.string(),
        details: z.array(z.object({ retryDelay: z.string().optional() })).optional(),
    }),
});

async function toError(response: Response): Promise<LlmError> {
    const parsed = ErrorBody.safeParse(await response.json().catch(() => null));
    const message = parsed.success ? parsed.data.error.message : response.statusText;
    const text = `Gemini ${response.status}: ${message}`;
    const details = { httpStatus: response.status };

    if (response.status !== 429) return new LlmError('error', text, details);

    // The wait is in the body ("31s"); a proxy may send the header instead.
    const delay = parsed.success
        ? parsed.data.error.details?.find((d) => d.retryDelay)?.retryDelay
        : undefined;
    const seconds = Number.parseFloat(delay ?? response.headers.get('retry-after') ?? '');
    return new LlmError('rate_limited', text, {
        ...details,
        retryAfterMs: seconds > 0 ? seconds * 1000 : undefined,
    });
}
