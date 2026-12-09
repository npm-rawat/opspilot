import { type Database, llmCalls } from '@opspilot/shared/db';
import { count, gte } from 'drizzle-orm';
import type { LlmCallLog, LlmCallRecord } from './router';

/** Stores every attempt in `llm_calls`. */
export class DbCallLog implements LlmCallLog {
    constructor(private readonly db: Database) {}

    async record(call: LlmCallRecord): Promise<string> {
        const [row] = await this.db
            .insert(llmCalls)
            .values(call)
            .returning({ id: llmCalls.id });
        return row.id;
    }

    async countSince(since: Date): Promise<number> {
        const [row] = await this.db
            .select({ total: count() })
            .from(llmCalls)
            .where(gte(llmCalls.createdAt, since));
        return row.total;
    }
}
