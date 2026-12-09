import type { LlmProvider, LlmRequest, LlmResult } from './types';

/** Test provider: answers from a function, no network. */
export class FakeProvider implements LlmProvider {
    readonly id = 'fake';
    readonly model = 'fake-1';
    readonly requests: LlmRequest[] = [];

    constructor(private readonly respond: (req: LlmRequest) => unknown) {}

    async generateJson(req: LlmRequest): Promise<LlmResult<unknown>> {
        this.requests.push(req);
        return {
            data: this.respond(req),
            provider: this.id,
            model: this.model,
            usage: { inputTokens: 100, outputTokens: 200 },
            latencyMs: 1,
        };
    }
}
