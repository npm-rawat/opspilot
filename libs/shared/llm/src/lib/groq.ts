import { z } from 'zod';
import { LlmError } from './errors';
import type { LlmProvider, LlmRequest, LlmResult } from './types';

const DEFAULT_BASE_URL = 'https://api.groq.com/openai/v1';

const Completion = z.object({
    choices: z
        .array(z.object({ message: z.object({ content: z.string().nullable() }) }))
        .min(1),
    usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }),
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
        const body = {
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
            response_format: {
                type: 'json_schema',
                json_schema: { name: 'response', strict: true, schema: jsonSchema },
            },
        };

        const response = await this.send(body, req.timeoutMs ?? 60_000);
        if (!response.ok) throw await toError(response);

        const completion = Completion.safeParse(await response.json().catch(() => null));
        if (!completion.success) {
            throw new LlmError('error', 'Unexpected response shape from Groq');
        }
        const { choices, usage } = completion.data;
        let data: unknown;
        try {
            data = JSON.parse(choices[0].message.content ?? '');
        } catch {
            throw new LlmError('invalid', 'The model did not return JSON');
        }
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

    private async send(body: object, timeoutMs: number): Promise<Response> {
        const send = this.options.fetch ?? fetch;
        try {
            return await send(
                `${this.options.baseUrl ?? DEFAULT_BASE_URL}/chat/completions`,
                {
                    method: 'POST',
                    headers: {
                        authorization: `Bearer ${this.options.apiKey}`,
                        'content-type': 'application/json',
                    },
                    body: JSON.stringify(body),
                    signal: AbortSignal.timeout(timeoutMs),
                },
            );
        } catch (error) {
            const timedOut = error instanceof Error && error.name === 'TimeoutError';
            throw new LlmError(
                timedOut ? 'timeout' : 'error',
                timedOut ? `No response in ${timeoutMs} ms` : 'Network request failed',
            );
        }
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
