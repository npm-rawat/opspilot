import { z } from 'zod';

export const CustomerPlan = z.enum(['free', 'pro', 'enterprise']);
export type CustomerPlan = z.infer<typeof CustomerPlan>;

export const Customer = z.object({
    id: z.uuid(),
    name: z.string().min(1).max(80),
    /** Synthetic data only: the reserved example.com domain. */
    email: z.email().endsWith('@example.com'),
    plan: CustomerPlan,
});
export type Customer = z.infer<typeof Customer>;
