import {
    Category,
    Priority,
    Sentiment,
    Team,
    TEAM_NAMES,
    TicketStatus,
} from '@opspilot/triage/contracts';

/** `account_access` reads as "Account access". */
export function labelText(value: string): string {
    const words = value.replace(/_/g, ' ');
    return words.charAt(0).toUpperCase() + words.slice(1);
}

export const TEAM_COLORS: Readonly<Record<Team, string>> = {
    identity: '#e5484d',
    billing: '#f08c00',
    engineering: '#5146e5',
    integrations: '#12b886',
    customer_success: '#3e7bfa',
};

/** How a choice looks in a menu. */
export interface Look {
    icon: string;
    color: string;
}

export const TEAM_LOOKS: Readonly<Record<Team, Look>> = {
    billing: { icon: 'receipt_long', color: TEAM_COLORS.billing },
    identity: { icon: 'badge', color: TEAM_COLORS.identity },
    engineering: { icon: 'engineering', color: TEAM_COLORS.engineering },
    integrations: { icon: 'cable', color: TEAM_COLORS.integrations },
    customer_success: { icon: 'support_agent', color: TEAM_COLORS.customer_success },
};

const options = (
    values: readonly string[],
    text = labelText,
    looks: Readonly<Record<string, Look>> = {},
) => values.map((value) => ({ value, text: text(value), ...looks[value] }));

export const CATEGORY_LOOKS: Readonly<Record<Category, Look>> = {
    billing: { icon: 'payments', color: '#f08c00' },
    account_access: { icon: 'lock', color: '#e5484d' },
    bug: { icon: 'bug_report', color: '#d6409f' },
    performance: { icon: 'speed', color: '#8e6cf0' },
    integration: { icon: 'extension', color: '#12b886' },
    how_to: { icon: 'help', color: '#3e7bfa' },
    feature_request: { icon: 'lightbulb', color: '#d9a400' },
};

export const PRIORITY_LOOKS: Readonly<Record<Priority, Look>> = {
    low: { icon: 'keyboard_arrow_down', color: '#8e8e93' },
    medium: { icon: 'drag_handle', color: '#3e7bfa' },
    high: { icon: 'keyboard_arrow_up', color: '#f08c00' },
    urgent: { icon: 'keyboard_double_arrow_up', color: '#e5484d' },
};

const SENTIMENT_LOOKS: Readonly<Record<Sentiment, Look>> = {
    negative: { icon: 'sentiment_very_dissatisfied', color: '#e5484d' },
    neutral: { icon: 'sentiment_neutral', color: '#d9a400' },
    positive: { icon: 'sentiment_very_satisfied', color: '#2fb457' },
};

export const STATUS_OPTIONS = options(TicketStatus.options);

/** The four labels an agent can set. */
export const LABEL_FIELDS = [
    {
        key: 'category',
        name: 'Category',
        options: options(Category.options, labelText, CATEGORY_LOOKS),
    },
    {
        key: 'priority',
        name: 'Priority',
        options: options(Priority.options, labelText, PRIORITY_LOOKS),
    },
    {
        key: 'sentiment',
        name: 'Sentiment',
        options: options(Sentiment.options, labelText, SENTIMENT_LOOKS),
    },
    {
        key: 'team',
        name: 'Team',
        options: options(Team.options, (team) => TEAM_NAMES[team as Team], TEAM_LOOKS),
    },
] as const;

export type LabelKey = (typeof LABEL_FIELDS)[number]['key'];

export function valueText(key: LabelKey, value: string): string {
    return key === 'team' ? TEAM_NAMES[value as Team] : labelText(value);
}

/** Ways to list approved tickets, offered only while one matches. */
export const APPROVALS = [
    { by: 'any', text: 'Approved', icon: 'verified', color: '#8e5cf7' },
    { by: 'agent', text: 'Manually approved', icon: 'how_to_reg', color: '#2fb457' },
    {
        by: 'autopilot',
        text: 'Approved by Autopilot',
        icon: 'planeCheck',
        color: '#32ade6',
    },
] as const;

/** How many tickets one of the approval entries would list. */
export function approvedCount(
    counts: Readonly<Record<'agent' | 'autopilot', number>> | undefined,
    by: (typeof APPROVALS)[number]['by'],
): number {
    if (!counts) return 0;
    return by === 'any' ? counts.agent + counts.autopilot : counts[by];
}
