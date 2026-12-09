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

const options = (values: readonly string[], text = labelText) =>
    values.map((value) => ({ value, text: text(value) }));

export const STATUS_OPTIONS = options(TicketStatus.options);

/** The four labels an agent can set. */
export const LABEL_FIELDS = [
    { key: 'category', name: 'Category', options: options(Category.options) },
    { key: 'priority', name: 'Priority', options: options(Priority.options) },
    { key: 'sentiment', name: 'Sentiment', options: options(Sentiment.options) },
    {
        key: 'team',
        name: 'Team',
        options: options(Team.options, (team) => TEAM_NAMES[team as Team]),
    },
] as const;

export type LabelKey = (typeof LABEL_FIELDS)[number]['key'];

export function valueText(key: LabelKey, value: string): string {
    return key === 'team' ? TEAM_NAMES[value as Team] : labelText(value);
}
