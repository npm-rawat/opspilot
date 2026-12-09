import { z } from 'zod';

export const Category = z.enum([
    'billing',
    'account_access',
    'bug',
    'performance',
    'integration',
    'how_to',
    'feature_request',
]);
export type Category = z.infer<typeof Category>;

/** Declared from lowest to highest: the database sorts by this order. */
export const Priority = z.enum(['low', 'medium', 'high', 'urgent']);
export type Priority = z.infer<typeof Priority>;

export const Sentiment = z.enum(['negative', 'neutral', 'positive']);
export type Sentiment = z.infer<typeof Sentiment>;

export const Team = z.enum([
    'billing',
    'identity',
    'engineering',
    'integrations',
    'customer_success',
]);
export type Team = z.infer<typeof Team>;

/** Used by the data generator, the classification prompt (M2) and hand review. */
export const PRIORITY_RUBRIC: Readonly<Record<Priority, string>> = {
    urgent: 'Many users blocked, data loss or security exposure',
    high: 'One user or team blocked with no workaround, or money wrongly charged',
    medium: 'Degraded but a workaround exists',
    low: 'Question, suggestion or cosmetic issue',
};

export const DEFAULT_TEAM: Readonly<Record<Category, Team>> = {
    billing: 'billing',
    account_access: 'identity',
    bug: 'engineering',
    performance: 'engineering',
    integration: 'integrations',
    how_to: 'customer_success',
    feature_request: 'customer_success',
};

export const TEAM_NAMES: Readonly<Record<Team, string>> = {
    billing: 'Billing',
    identity: 'Identity',
    engineering: 'Engineering',
    integrations: 'Integrations',
    customer_success: 'Customer Success',
};
