import { GeminiProvider } from './gemini';
import { GroqProvider } from './groq';
import type { LlmProvider } from './types';

const PROVIDERS = {
    gemini: {
        keyName: 'GEMINI_API_KEY',
        create: (apiKey: string, model: string) => new GeminiProvider({ apiKey, model }),
    },
    groq: {
        keyName: 'GROQ_API_KEY',
        create: (apiKey: string, model: string) => new GroqProvider({ apiKey, model }),
    },
};

export class MissingKeyError extends Error {
    constructor(keyName: string) {
        super(`${keyName} is not set`);
        this.name = 'MissingKeyError';
    }
}

type KeySource = Record<string, string | undefined>;

/**
 * Builds a provider from a `provider:model` config value, for example
 * `groq:openai/gpt-oss-120b`.
 */
export function createProvider(spec: string, env: KeySource = process.env): LlmProvider {
    const separator = spec.indexOf(':');
    const id = spec.slice(0, separator).trim();
    const model = spec.slice(separator + 1).trim();
    if (separator < 1 || !model) {
        throw new Error(`Expected "provider:model", got "${spec}"`);
    }
    if (!Object.hasOwn(PROVIDERS, id)) throw new Error(`Unknown LLM provider "${id}"`);
    const { keyName, create } = PROVIDERS[id as keyof typeof PROVIDERS];
    const apiKey = env[keyName];
    if (!apiKey) throw new MissingKeyError(keyName);
    return create(apiKey, model);
}

/**
 * Builds a primary-then-fallback list from a comma-separated config value.
 * Entries without an API key are skipped; a malformed entry is still an error.
 */
export function createProviderChain(
    specs: string,
    env: KeySource,
    onSkip: (spec: string, reason: string) => void = () => undefined,
): LlmProvider[] {
    return specs
        .split(',')
        .map((spec) => spec.trim())
        .filter(Boolean)
        .flatMap((spec) => {
            try {
                return [createProvider(spec, env)];
            } catch (error) {
                if (!(error instanceof MissingKeyError)) throw error;
                onSkip(spec, error.message);
                return [];
            }
        });
}
