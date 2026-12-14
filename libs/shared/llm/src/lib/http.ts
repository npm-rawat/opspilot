import { LlmError } from './errors';

/** One POST with a deadline. A failure to get any response becomes an `LlmError`. */
export async function postJson(
    url: string,
    headers: Record<string, string>,
    body: object,
    /** Milliseconds, or the caller's own signal. */
    deadline: number | AbortSignal,
    send: typeof fetch = fetch,
): Promise<Response> {
    try {
        return await send(url, {
            method: 'POST',
            headers: { ...headers, 'content-type': 'application/json' },
            body: JSON.stringify(body),
            signal:
                typeof deadline === 'number' ? AbortSignal.timeout(deadline) : deadline,
        });
    } catch (error) {
        const timedOut = error instanceof Error && error.name === 'TimeoutError';
        throw new LlmError(
            timedOut ? 'timeout' : 'error',
            timedOut ? `No response in ${String(deadline)} ms` : 'Network request failed',
        );
    }
}

/** The JSON of each `data:` line of a server-sent event stream. */
export async function* serverSentData(response: Response): AsyncGenerator<unknown> {
    const reader = response.body?.getReader();
    if (!reader) throw new LlmError('error', 'The response has no body');
    const decoder = new TextDecoder();
    let buffer = '';
    try {
        for (;;) {
            const { done, value } = await reader.read().catch(() => {
                throw new LlmError('error', 'The connection was lost');
            });
            buffer += done ? '\n' : decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';
            for (const line of lines) {
                if (!line.startsWith('data:')) continue;
                const data = line.slice('data:'.length).trim();
                if (data === '[DONE]') return;
                if (data) yield parseEvent(data);
            }
            if (done) return;
        }
    } finally {
        await reader.cancel().catch(() => undefined);
    }
}

function parseEvent(data: string): unknown {
    try {
        return JSON.parse(data);
    } catch {
        throw new LlmError('error', 'The stream sent something unreadable');
    }
}

export function parseModelJson(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        throw new LlmError('invalid', 'The model did not return JSON');
    }
}
