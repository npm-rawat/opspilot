import { z } from 'zod';
import { LlmError } from './errors';
import { parseModelJson, postJson, serverSentData } from './http';
import type { LlmChunk, LlmProvider, LlmRequest, LlmResult } from './types';

const DEFAULT_BASE_URL = 'https://api.groq.com/openai/v1';

const Completion = z.object({
    choices: z
        .array(z.object({ message: z.object({ content: z.string().nullable() }) }))
        .min(1),
    usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }),
});

const Usage = z.object({ prompt_tokens: z.number(), completion_tokens: z.number() });

const StreamEvent = z.object({
    choices: z
        .array(
            z.object({
                delta: z.object({ content: z.string().nullish() }).optional(),
                finish_reason: z.string().nullish(),
            }),
        )
        .default([]),
    usage: Usage.nullish(),
    /** Where Groq reports the usage of a stream. */
    x_groq: z.object({ usage: Usage.nullish() }).nullish(),
    error: z.object({ message: z.string() }).optional(),
});

export interface GroqOptions {
    apiKey: string;
    model: string;
    baseUrl?: string;
    fetch?: typeof fetch;
}

/** Groq's OpenAI-compatible API, using strict JSON-schema output. */
export class GroqProvider implements LlmProvider {
    readonly id = 'groq';
    readonly model: string;

    constructor(private readonly options: GroqOptions) {
        this.model = options.model;
    }

    async generateJson(req: LlmRequest, jsonSchema: object): Promise<LlmResult<unknown>> {
        const started = Date.now();
        const response = await this.post(req, {
            response_format: {
                type: 'json_schema',
                json_schema: { name: 'response', strict: true, schema: jsonSchema },
            },
        });

        const completion = Completion.safeParse(await response.json().catch(() => null));
        if (!completion.success) {
            throw new LlmError('error', 'Unexpected response shape from Groq');
        }
        const { choices, usage } = completion.data;
        const data = parseModelJson(choices[0].message.content ?? '');
        return {
            data,
            provider: this.id,
            model: this.model,
            usage: {
                inputTokens: usage.prompt_tokens,
                outputTokens: usage.completion_tokens,
            },
            latencyMs: Date.now() - started,
        };
    }

    async *streamText(req: LlmRequest): AsyncGenerator<LlmChunk> {
        const response = await this.post(req, { stream: true });
        let finish: string | undefined;
        for await (const data of serverSentData(response)) {
            const event = StreamEvent.safeParse(data);
            if (!event.success) {
                throw new LlmError('error', 'Unexpected stream shape from Groq');
            }
            const { choices, usage, x_groq, error } = event.data;
            if (error) throw new LlmError('error', `Groq: ${error.message}`);
            finish = choices[0]?.finish_reason ?? finish;
            const counted = usage ?? x_groq?.usage;
            const text = choices[0]?.delta?.content ?? '';
            if (text || counted) {
                yield {
                    text,
                    ...(counted && {
                        usage: {
                            inputTokens: counted.prompt_tokens,
                            outputTokens: counted.completion_tokens,
                        },
                    }),
                };
            }
        }
        if (finish !== 'stop') {
            throw finish
                ? new LlmError('invalid', `Groq stopped early: ${finish}`)
                : new LlmError('error', 'The Groq stream ended early');
        }
    }

    private async post(req: LlmRequest, extra: object): Promise<Response> {
        const response = await postJson(
            `${this.options.baseUrl ?? DEFAULT_BASE_URL}/chat/completions`,
            { authorization: `Bearer ${this.options.apiKey}` },
            {
                model: this.model,
                messages: [
                    { role: 'system', content: req.system },
                    { role: 'user', content: req.user },
                ],
                temperature: req.temperature,
                max_completion_tokens: req.maxOutputTokens,
                ...(this.model.includes('gpt-oss') && {
                    reasoning_effort: req.reasoningEffort,
                    include_reasoning: false,
                }),
                ...extra,
            },
            req.signal ?? req.timeoutMs ?? 60_000,
            this.options.fetch,
        );
        if (!response.ok) throw await toError(response);
        return response;
    }
}

const ErrorBody = z.object({
    error: z.object({ message: z.string(), code: z.string().optional() }),
});

async function toError(response: Response): Promise<LlmError> {
    const parsed = ErrorBody.safeParse(await response.json().catch(() => null));
    const message = parsed.success ? parsed.data.error.message : response.statusText;
    const text = `Groq ${response.status}: ${message}`;
    const details = { httpStatus: response.status };

    if (response.status === 429) {
        const seconds = Number(response.headers.get('retry-after'));
        return new LlmError('rate_limited', text, {
            ...details,
            retryAfterMs: seconds > 0 ? seconds * 1000 : undefined,
        });
    }
    // Strict mode reports output that missed the schema as a 400.
    if (parsed.success && parsed.data.error.code === 'json_validate_failed') {
        return new LlmError('invalid', text, details);
    }
    return new LlmError('error', text, details);
}
