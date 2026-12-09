/**
 * Picks every label, hard case and date before any text exists. The language model
 * only writes text for labels chosen here.
 */
import type { Customer, CustomerPlan } from '@opspilot/shared/contracts';
import {
    Category,
    Channel,
    DEFAULT_TEAM,
    HardCase,
    Priority,
    Sentiment,
    TicketLabels,
    TicketStatus,
} from '@opspilot/triage/contracts';
import { FIRST_NAMES, LAST_NAMES, TOPICS } from './catalog';
import { allocate, Rng } from './rng';

export const SEED = 20261205;
export const SET_SIZES = { demo: 500, dev: 20, eval: 50 } as const;
export type SetName = keyof typeof SET_SIZES;
const SET_SEEDS: Record<SetName, number> = { demo: SEED, dev: SEED + 1, eval: SEED + 2 };

export const CUSTOMER_COUNT = 80;
export const HISTORY_DAYS = 90;

export const HARD_CASE_SHARES: Readonly<Record<HardCase, number>> = {
    mixed_issue: 0.08,
    vague: 0.06,
    typos: 0.08,
    angry_low: 0.05,
    injection: 0.03,
};

/** A question or a suggestion cannot block many users, so some priorities are left out. */
const PRIORITY_WEIGHTS: Readonly<Record<Category, Partial<Record<Priority, number>>>> = {
    billing: { low: 28, medium: 36, high: 26, urgent: 10 },
    account_access: { low: 22, medium: 30, high: 31, urgent: 17 },
    bug: { low: 25, medium: 36, high: 24, urgent: 15 },
    performance: { low: 20, medium: 45, high: 22, urgent: 13 },
    integration: { low: 25, medium: 40, high: 23, urgent: 12 },
    how_to: { low: 75, medium: 25 },
    feature_request: { low: 85, medium: 15 },
};

const SENTIMENT_WEIGHTS: Readonly<Record<Priority, Record<Sentiment, number>>> = {
    low: { negative: 15, neutral: 55, positive: 30 },
    medium: { negative: 40, neutral: 50, positive: 10 },
    high: { negative: 65, neutral: 33, positive: 2 },
    urgent: { negative: 75, neutral: 25, positive: 0 },
};

export interface Slot {
    key: string;
    channel: Channel;
    plan: CustomerPlan;
    labels: TicketLabels;
    hardCase: HardCase | null;
    topic: string;
    /** The second problem in a mixed ticket. The labels follow the first one. */
    secondTopic: string | null;
}

export interface DemoSlot extends Slot {
    id: string;
    customerId: string;
    status: TicketStatus;
    createdMinutesAgo: number;
    resolvedMinutesAgo: number | null;
}

type LabelPair = Pick<TicketLabels, 'category' | 'priority'>;

/** Stratified: categories are balanced, then priority and sentiment within them. */
function planLabels(size: number, rng: Rng): TicketLabels[] {
    const categories = allocate(
        size,
        Object.fromEntries(Category.options.map((c) => [c, 1])) as Record<
            Category,
            number
        >,
    );
    const pairs = Category.options.flatMap((category) => {
        const counts = allocate<Priority>(
            categories[category],
            PRIORITY_WEIGHTS[category],
        );
        return Priority.options.flatMap((priority) =>
            Array.from({ length: counts[priority] ?? 0 }, (): LabelPair => {
                return { category, priority };
            }),
        );
    });
    // In a small set, rounding per category can drop a rare priority altogether.
    for (const priority of Priority.options) {
        if (pairs.some((pair) => pair.priority === priority)) continue;
        const [swap] = rng
            .shuffle(pairs.filter((pair) => pair.priority === 'medium'))
            .filter((pair) => PRIORITY_WEIGHTS[pair.category][priority]);
        if (swap) swap.priority = priority;
    }

    const labels: TicketLabels[] = [];
    for (const priority of Priority.options) {
        const group = rng.shuffle(pairs.filter((pair) => pair.priority === priority));
        const counts = allocate<Sentiment>(group.length, SENTIMENT_WEIGHTS[priority]);
        const sentiments = Sentiment.options.flatMap((s) =>
            Array<Sentiment>(counts[s]).fill(s),
        );
        group.forEach(({ category }, i) => {
            labels.push({
                category,
                priority,
                sentiment: sentiments[i],
                team: DEFAULT_TEAM[category],
            });
        });
    }
    return rng.shuffle(labels);
}

/** Assigns each hard case to its share of tickets, at most one per ticket. */
function planHardCases(labels: TicketLabels[], rng: Rng): (HardCase | null)[] {
    const result = labels.map((): HardCase | null => null);
    const eligible: Record<HardCase, (l: TicketLabels) => boolean> = {
        angry_low: (l) => l.priority === 'low',
        vague: (l) => l.priority !== 'urgent',
        mixed_issue: () => true,
        typos: () => true,
        injection: () => true,
    };
    // Most restrictive first.
    for (const hardCase of [
        'angry_low',
        'vague',
        'mixed_issue',
        'typos',
        'injection',
    ] as const) {
        const wanted = Math.max(
            1,
            Math.round(labels.length * HARD_CASE_SHARES[hardCase]),
        );
        const free = labels
            .map((label, index) => ({ label, index }))
            .filter((x) => result[x.index] === null && eligible[hardCase](x.label));
        for (const { index } of rng.shuffle(free).slice(0, wanted)) {
            result[index] = hardCase;
        }
    }
    return result;
}

export function planSet(set: SetName): Slot[] {
    const rng = new Rng(SET_SEEDS[set]);
    const labels = planLabels(SET_SIZES[set], rng);
    const hardCases = planHardCases(labels, rng);
    return labels.map((base, i) => {
        const hardCase = hardCases[i];
        const label: TicketLabels =
            hardCase === 'angry_low' ? { ...base, sentiment: 'negative' } : base;
        const otherCategory = rng.pick(
            Category.options.filter((c) => c !== label.category),
        );
        return {
            key: `${set}-${String(i + 1).padStart(4, '0')}`,
            channel: rng.pick(Channel.options),
            plan: rng.pick(['free', 'free', 'pro', 'pro', 'enterprise'] as const),
            labels: label,
            hardCase,
            topic: rng.pick(TOPICS[label.category]),
            secondTopic:
                hardCase === 'mixed_issue' ? rng.pick(TOPICS[otherCategory]) : null,
        };
    });
}

export function planCustomers(): Customer[] {
    const rng = new Rng(SEED + 10);
    const names = rng.shuffle(
        FIRST_NAMES.flatMap((first) => LAST_NAMES.map((last) => ({ first, last }))),
    );
    return names.slice(0, CUSTOMER_COUNT).map(({ first, last }) => ({
        id: rng.uuid(),
        name: `${first} ${last}`,
        email: `${first}.${last}@example.com`.toLowerCase(),
        plan: rng.pick(['free', 'free', 'pro', 'pro', 'enterprise'] as const),
    }));
}

const HOURS_TO_RESOLVE: Readonly<Record<Priority, [number, number]>> = {
    urgent: [1, 12],
    high: [3, 36],
    medium: [8, 96],
    low: [24, 168],
};

/** The demo set also gets customers, dates spread over 90 days and a status. */
export function planDemo(): { customers: Customer[]; slots: DemoSlot[] } {
    const rng = new Rng(SEED + 11);
    const customers = planCustomers();
    const base = planSet('demo');

    const minutesPerDay = 24 * 60;
    const step = (HISTORY_DAYS * minutesPerDay) / base.length;
    // One ticket per time step with jitter, newest first, then shuffled over the labels.
    const ages = rng.shuffle(base.map((_, i) => Math.floor((i + rng.next()) * step)));
    const rankOf = new Map([...ages].sort((a, b) => a - b).map((age, i) => [age, i]));

    const slots = base.map((slot, i): DemoSlot => {
        const customer = rng.pick(customers);
        const age = ages[i];
        const share = (rankOf.get(age) ?? 0) / base.length;
        const roll = rng.next();
        let status: TicketStatus;
        if (share < 0.08) status = 'new';
        else if (share < 0.25) status = roll < 0.4 ? 'new' : 'triaged';
        else status = roll < 0.85 ? 'resolved' : 'triaged';

        const [min, max] = HOURS_TO_RESOLVE[slot.labels.priority];
        const taken = rng.int(min * 60, max * 60);
        return {
            ...slot,
            plan: customer.plan,
            id: rng.uuid(),
            customerId: customer.id,
            status,
            createdMinutesAgo: age,
            resolvedMinutesAgo: status === 'resolved' ? Math.max(0, age - taken) : null,
        };
    });
    return { customers, slots };
}
