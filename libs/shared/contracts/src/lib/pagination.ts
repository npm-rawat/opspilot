import { z } from 'zod';

export const PageQuery = z.object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type PageQuery = z.infer<typeof PageQuery>;

export function pageOf<T extends z.ZodType>(item: T) {
    return z.object({
        items: z.array(item),
        page: z.number().int().min(1),
        pageSize: z.number().int().min(1),
        total: z.number().int().nonnegative(),
    });
}
