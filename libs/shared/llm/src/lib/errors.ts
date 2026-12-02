import type { LlmCallStatus } from '@opspilot/shared/contracts';

export type LlmErrorKind = Exclude<LlmCallStatus, 'ok'>;

export class LlmError extends Error {
    constructor(
        readonly kind: LlmErrorKind,
        message: string,
        readonly details: { httpStatus?: number; retryAfterMs?: number } = {},
    ) {
        super(message);
        this.name = 'LlmError';
    }
}
