/** Shapes of the committed JSON fixtures under `data/`. */
import { Customer, CustomerPlan } from '@opspilot/shared/contracts';
import { z } from 'zod';
import { Category, DEFAULT_TEAM, Priority, Sentiment, Team } from './labels';
import { Channel, TicketStatus } from './ticket';

export const HardCase = z.enum([
    'mixed_issue',
    'vague',
    'typos',
    'angry_low',
    'injection',
]);
export type HardCase = z.infer<typeof HardCase>;

export const TicketLabels = z
    .strictObject({
        category: Category,
        priority: Priority,
        sentiment: Sentiment,
        team: Team,
    })
    .refine((labels) => labels.team === DEFAULT_TEAM[labels.category], {
        message: 'team does not follow the routing table',
        path: ['team'],
    });
export type TicketLabels = z.infer<typeof TicketLabels>;

export const LabelledTicket = z.strictObject({
    key: z.string().regex(/^(demo|dev|eval)-\d{4}$/),
    channel: Channel,
    plan: CustomerPlan,
    subject: z.string().min(3).max(150),
    body: z.string().min(15).max(2000),
    summary: z.string().min(10).max(300),
    labels: TicketLabels,
    hardCase: HardCase.nullable(),
});
export type LabelledTicket = z.infer<typeof LabelledTicket>;

/** The dev and eval sets. */
export const LabelledSet = z.strictObject({ tickets: z.array(LabelledTicket) });
export type LabelledSet = z.infer<typeof LabelledSet>;

export const DemoTicket = LabelledTicket.extend({
    id: z.uuid(),
    customerId: z.uuid(),
    status: TicketStatus,
    /** Ages are relative, so seeded data always covers the last 90 days. */
    createdMinutesAgo: z.number().int().nonnegative(),
    resolvedMinutesAgo: z.number().int().nonnegative().nullable(),
});
export type DemoTicket = z.infer<typeof DemoTicket>;

export const DemoDataset = z.strictObject({
    customers: z.array(Customer),
    tickets: z.array(DemoTicket),
});
export type DemoDataset = z.infer<typeof DemoDataset>;
