import type { LlmRequest } from '@opspilot/shared/llm';
import type { CustomerPlan } from '@opspilot/shared/contracts';
import type {
    Category,
    Channel,
    MessageAuthor,
    Priority,
    Sentiment,
    Team,
} from '@opspilot/triage/contracts';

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

export interface DraftInput {
    subject: string;
    channel: Channel;
    plan: CustomerPlan;
    customerName: string;
    /** The labels in force on the ticket; null before triage. */
    labels: {
        category: Category;
        priority: Priority;
        sentiment: Sentiment;
        team: Team;
    } | null;
    messages: { author: MessageAuthor; body: string }[];
}

export interface DraftPrompt {
    id: 'draft';
    version: string;
    system: string;
    buildUser(input: DraftInput): string;
    params: Omit<LlmRequest, 'system' | 'user'>;
}
