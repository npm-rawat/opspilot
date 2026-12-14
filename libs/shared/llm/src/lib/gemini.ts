import { z } from 'zod';
import { LlmError } from './errors';
import { parseModelJson, postJson, serverSentData } from './http';
import type { LlmChunk, LlmProvider, LlmRequest, LlmResult, LlmUsage } from './types';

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

/** A stream sends the same shape in pieces, so any part may be missing. */
const StreamEvent = z.object({
    candidates: z.array(Generation.shape.candidates.element).optional(),
    usageMetadata: Generation.shape.usageMetadata.optional(),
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
        const response = await this.post(req, 'generateContent', {
            responseMimeType: 'application/json',
            responseJsonSchema: jsonSchema,
        });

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
        return {
            data: parseModelJson(answerText(candidate)),
            provider: this.id,
            model: this.model,
            usage: toUsage(parsed.data.usageMetadata),
            latencyMs: Date.now() - started,
        };
    }

    async *streamText(req: LlmRequest): AsyncGenerator<LlmChunk> {
        const response = await this.post(req, 'streamGenerateContent?alt=sse');
        let finish: string | undefined;
        let usage: LlmUsage | undefined;
        for await (const data of serverSentData(response)) {
            const event = StreamEvent.safeParse(data);
            if (!event.success) {
                throw new LlmError('error', 'Unexpected stream shape from Gemini');
            }
            const candidate = event.data.candidates?.[0];
            finish = candidate?.finishReason ?? finish;
            // Counts grow as the answer does; the last ones are the totals.
            if (event.data.usageMetadata) usage = toUsage(event.data.usageMetadata);
            const text = candidate ? answerText(candidate) : '';
            if (text) yield { text };
        }
        if (finish !== 'STOP') {
            throw finish
                ? new LlmError('invalid', `Gemini stopped early: ${finish}`)
                : new LlmError('error', 'The Gemini stream ended early');
        }
        if (usage) yield { text: '', usage };
    }

    private async post(
        req: LlmRequest,
        method: string,
        output: object = {},
    ): Promise<Response> {
        const response = await postJson(
            `${this.options.baseUrl ?? DEFAULT_BASE_URL}/models/${this.model}:${method}`,
            // The key goes in a header so it never appears in a logged URL.
            { 'x-goog-api-key': this.options.apiKey },
            {
                systemInstruction: { parts: [{ text: req.system }] },
                contents: [{ role: 'user', parts: [{ text: req.user }] }],
                generationConfig: {
                    temperature: req.temperature,
                    maxOutputTokens: req.maxOutputTokens,
                    ...output,
                    ...(req.reasoningEffort && {
                        thinkingConfig: { thinkingLevel: req.reasoningEffort },
                    }),
                },
            },
            req.signal ?? req.timeoutMs ?? 60_000,
            this.options.fetch,
        );
        if (!response.ok) throw await toError(response);
        return response;
    }
}

function answerText(candidate: z.infer<typeof Generation>['candidates'][number]): string {
    return (candidate.content?.parts ?? [])
        .filter((part) => !part.thought)
        .map((part) => part.text ?? '')
        .join('');
}

function toUsage(usage: z.infer<typeof Generation>['usageMetadata']): LlmUsage {
    return {
        inputTokens: usage.promptTokenCount,
        // Thinking tokens are billed as output.
        outputTokens: usage.candidatesTokenCount + usage.thoughtsTokenCount,
    };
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
