import { Category, DEFAULT_TEAM, HardCase, Priority } from '@opspilot/triage/contracts';
import { HARD_CASE_SHARES, HISTORY_DAYS, planDemo, planSet, SET_SIZES } from './plan';
import { allocate } from './rng';

describe('allocate', () => {
    it('splits a total without losing items to rounding', () => {
        expect(allocate(10, { a: 1, b: 1, c: 1 })).toEqual({ a: 4, b: 3, c: 3 });
    });
});

describe('planSet', () => {
    it.each(['demo', 'dev', 'eval'] as const)('plans a stratified %s set', (set) => {
        const slots = planSet(set);
        expect(slots).toHaveLength(SET_SIZES[set]);

        const perCategory = Category.options.map(
            (c) => slots.filter((s) => s.labels.category === c).length,
        );
        expect(Math.max(...perCategory) - Math.min(...perCategory)).toBeLessThanOrEqual(
            1,
        );
        for (const priority of Priority.options) {
            expect(slots.some((s) => s.labels.priority === priority)).toBe(true);
        }
        for (const slot of slots) {
            expect(slot.labels.team).toBe(DEFAULT_TEAM[slot.labels.category]);
        }
    });

    it('includes every hard case at its share', () => {
        const slots = planSet('demo');
        for (const hardCase of HardCase.options) {
            const found = slots.filter((s) => s.hardCase === hardCase);
            expect(found).toHaveLength(Math.round(500 * HARD_CASE_SHARES[hardCase]));
        }
        for (const slot of slots.filter((s) => s.hardCase === 'angry_low')) {
            expect(slot.labels).toMatchObject({ priority: 'low', sentiment: 'negative' });
        }
    });

    it('is reproducible from the seed', () => {
        expect(planSet('eval')).toEqual(planSet('eval'));
        expect(planDemo()).toEqual(planDemo());
    });
});

describe('planDemo', () => {
    it('spreads tickets over the history window with consistent statuses', () => {
        const { customers, slots } = planDemo();
        const window = HISTORY_DAYS * 24 * 60;
        const ages = slots.map((s) => s.createdMinutesAgo);
        expect(Math.max(...ages)).toBeLessThan(window);
        expect(Math.max(...ages)).toBeGreaterThan(window * 0.9);
        for (const slot of slots) {
            expect(slot.resolvedMinutesAgo === null).toBe(slot.status !== 'resolved');
            const customer = customers.find((c) => c.id === slot.customerId);
            expect(customer?.plan).toBe(slot.plan);
        }
    });
});
