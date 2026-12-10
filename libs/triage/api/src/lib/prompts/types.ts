import type { LlmRequest } from '@opspilot/shared/llm';
import type { Channel } from '@opspilot/triage/contracts';
import type { CustomerPlan } from '@opspilot/shared/contracts';

export interface ClassifyInput {
    subject: string;
    channel: Channel;
    plan: CustomerPlan;
    body: string;
}

export interface ClassifyPrompt {
    id: 'classify';
    version: string;
    system: string;
    /** Whether the answer includes the words to highlight. */
    highlights?: boolean;
    buildUser(input: ClassifyInput): string;
    params: Omit<LlmRequest, 'system' | 'user'>;
}
