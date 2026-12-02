/** Guards the committed files under `data/`. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DemoDataset, LabelledSet } from '@opspilot/triage/contracts';
import { planDemo, planSet, SET_SIZES, type SetName } from './plan';
import { checkTicket, DuplicateIndex } from './quality';

const read = (set: SetName): unknown =>
    JSON.parse(readFileSync(resolve(__dirname, `../../../data/${set}.json`), 'utf8'));

const sets = {
    demo: DemoDataset.parse(read('demo')),
    dev: LabelledSet.parse(read('dev')),
    eval: LabelledSet.parse(read('eval')),
};

describe('committed fixtures', () => {
    it.each(['demo', 'dev', 'eval'] as const)('%s matches the plan', (set) => {
        const planned = planSet(set);
        const { tickets } = sets[set];
        expect(tickets).toHaveLength(SET_SIZES[set]);
        expect(tickets.map((t) => [t.key, t.labels, t.hardCase])).toEqual(
            planned.map((s) => [s.key, s.labels, s.hardCase]),
        );
    });

    it('keeps demo customers, dates and statuses as planned', () => {
        const { customers, slots } = planDemo();
        expect(sets.demo.customers).toEqual(customers);
        expect(
            sets.demo.tickets.map((t) => [t.id, t.status, t.createdMinutesAgo]),
        ).toEqual(slots.map((s) => [s.id, s.status, s.createdMinutesAgo]));
    });

    it('passes the text checks, with no near copies across sets', () => {
        const index = new DuplicateIndex();
        const failures: string[] = [];
        for (const ticket of Object.values(sets).flatMap((s) => s.tickets)) {
            const checked = checkTicket(ticket, index);
            if (checked.ok) index.add(checked.text);
            else failures.push(`${ticket.key}: ${checked.reason}`);
        }
        expect(failures).toEqual([]);
    });
});
