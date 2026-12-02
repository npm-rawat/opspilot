export interface LlmRequest {
    system: string;
    user: string;
    temperature?: number;
    maxOutputTokens?: number;
    /** Honoured by reasoning models, ignored by the others. */
    reasoningEffort?: 'low' | 'medium' | 'high';
    timeoutMs?: number;
}

export interface LlmUsage {
    inputTokens: number;
    outputTokens: number;
}

export interface LlmResult<T> {
    data: T;
    provider: string;
    model: string;
    usage: LlmUsage;
    latencyMs: number;
}

/**
 * One provider and model. Adapters make a single attempt: retry, fallback, schema
 * validation and logging belong to the caller (the router, from M2).
 * `streamText` is added with drafting.
 */
export interface LlmProvider {
    readonly id: string;
    readonly model: string;
    /** Resolves with parsed JSON that the caller must still validate. */
    generateJson(req: LlmRequest, jsonSchema: object): Promise<LlmResult<unknown>>;
}
