import { LlmError } from './errors';

/** One POST with a deadline. A failure to get any response becomes an `LlmError`. */
export async function postJson(
    url: string,
    headers: Record<string, string>,
    body: object,
    timeoutMs: number,
    send: typeof fetch = fetch,
): Promise<Response> {
    try {
        return await send(url, {
            method: 'POST',
            headers: { ...headers, 'content-type': 'application/json' },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(timeoutMs),
        });
    } catch (error) {
        const timedOut = error instanceof Error && error.name === 'TimeoutError';
        throw new LlmError(
            timedOut ? 'timeout' : 'error',
            timedOut ? `No response in ${timeoutMs} ms` : 'Network request failed',
        );
    }
}

export function parseModelJson(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        throw new LlmError('invalid', 'The model did not return JSON');
    }
}
