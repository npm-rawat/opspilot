import { TicketLabels } from './dataset';
import { Category, DEFAULT_TEAM } from './labels';
import { TicketListQuery } from './ticket';

describe('TicketListQuery', () => {
    it('applies defaults and coerces query strings', () => {
        expect(TicketListQuery.parse({})).toEqual({
            page: 1,
            pageSize: 20,
            sort: '-createdAt',
        });
        expect(TicketListQuery.parse({ page: '3', pageSize: '50' })).toMatchObject({
            page: 3,
            pageSize: 50,
        });
    });

    it('rejects unknown filters and oversized pages', () => {
        expect(TicketListQuery.safeParse({ colour: 'red' }).success).toBe(false);
        expect(TicketListQuery.safeParse({ pageSize: '101' }).success).toBe(false);
    });
});

describe('TicketLabels', () => {
    it('requires the team from the routing table', () => {
        const labels = { priority: 'low', sentiment: 'neutral' };
        for (const category of Category.options) {
            const team = DEFAULT_TEAM[category];
            const parsed = TicketLabels.safeParse({ ...labels, category, team });
            expect(parsed.success).toBe(true);
        }
        const wrong = { ...labels, category: 'bug', team: 'billing' };
        expect(TicketLabels.safeParse(wrong).success).toBe(false);
    });
});
