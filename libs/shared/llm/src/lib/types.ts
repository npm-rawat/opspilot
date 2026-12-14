export interface LlmRequest {
    system: string;
    user: string;
    temperature?: number;
    maxOutputTokens?: number;
    /** Honoured by reasoning models, ignored by the others. */
    reasoningEffort?: 'low' | 'medium' | 'high';
    timeoutMs?: number;
    /** Cancels a stream. When given, it is the only deadline. */
    signal?: AbortSignal;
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

/** A piece of streamed text. The last chunk carries the usage. */
export interface LlmChunk {
    text: string;
    usage?: LlmUsage;
}

/**
 * One provider and model. Adapters make a single attempt: retry, fallback, schema
 * validation and logging belong to the caller (the router).
 */
export interface LlmProvider {
    readonly id: string;
    readonly model: string;
    /** Resolves with parsed JSON that the caller must still validate. */
    generateJson(req: LlmRequest, jsonSchema: object): Promise<LlmResult<unknown>>;
    /** Plain text as it is written. Fails if the answer is cut off. */
    streamText(req: LlmRequest): AsyncIterable<LlmChunk>;
}
