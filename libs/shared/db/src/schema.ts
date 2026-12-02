/**
 * Core tables, shared by every module. Imported as `@opspilot/shared/db/schema`
 * so drizzle-kit and scripts can load it without the NestJS module.
 */
import { CustomerPlan, LlmCallStatus, Role } from '@opspilot/shared/contracts';
import {
    boolean,
    index,
    integer,
    pgEnum,
    pgTable,
    text,
    timestamp,
    uuid,
    varchar,
} from 'drizzle-orm/pg-core';

/** Zod lists enum options as an array; Drizzle wants a non-empty tuple. */
export function enumValues<T extends string>(options: readonly T[]): [T, ...T[]] {
    return options as unknown as [T, ...T[]];
}

export const userRole = pgEnum('user_role', enumValues(Role.options));
export const customerPlan = pgEnum('customer_plan', enumValues(CustomerPlan.options));
export const llmCallStatus = pgEnum('llm_call_status', enumValues(LlmCallStatus.options));

export const users = pgTable('users', {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 80 }).notNull(),
    role: userRole('role').notNull(),
});

export const customers = pgTable('customers', {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 80 }).notNull(),
    email: varchar('email', { length: 160 }).notNull().unique(),
    plan: customerPlan('plan').notNull(),
});

export const teams = pgTable('teams', {
    id: varchar('id', { length: 40 }).primaryKey(),
    name: varchar('name', { length: 80 }).notNull(),
});

/** One row per provider attempt, written by the LLM router from M2. */
export const llmCalls = pgTable(
    'llm_calls',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        requestId: varchar('request_id', { length: 64 }).notNull(),
        module: varchar('module', { length: 40 }).notNull(),
        task: varchar('task', { length: 40 }).notNull(),
        provider: varchar('provider', { length: 40 }).notNull(),
        model: text('model').notNull(),
        promptVersion: varchar('prompt_version', { length: 20 }).notNull(),
        inputTokens: integer('input_tokens').notNull().default(0),
        outputTokens: integer('output_tokens').notNull().default(0),
        latencyMs: integer('latency_ms').notNull(),
        firstTokenMs: integer('first_token_ms'),
        status: llmCallStatus('status').notNull(),
        attempt: integer('attempt').notNull().default(1),
        isFallback: boolean('is_fallback').notNull().default(false),
        createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    },
    (table) => [index('llm_calls_created_at_idx').on(table.createdAt)],
);
