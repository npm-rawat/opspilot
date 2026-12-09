import { GroqProvider } from './groq';
import type { LlmProvider } from './types';

/**
 * Builds a provider from a `provider:model` config value, for example
 * `groq:openai/gpt-oss-120b`. The Gemini adapter arrives in M2.
 */
export function createProvider(
    spec: string,
    env: Record<string, string | undefined> = process.env,
): LlmProvider {
    const separator = spec.indexOf(':');
    const id = spec.slice(0, separator);
    const model = spec.slice(separator + 1).trim();
    if (separator < 1 || !model) {
        throw new Error(`Expected "provider:model", got "${spec}"`);
    }
    if (id === 'groq') {
        const apiKey = env['GROQ_API_KEY'];
        if (!apiKey) throw new Error('GROQ_API_KEY is not set');
        return new GroqProvider({ apiKey, model });
    }
    throw new Error(`Unknown LLM provider "${id}"`);
}
