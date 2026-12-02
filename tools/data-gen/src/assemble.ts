/** Joins planned slots with their text into validated fixtures. */
import {
    DemoDataset,
    LabelledSet,
    type LabelledTicket,
} from '@opspilot/triage/contracts';
import { planDemo, planSet, type SetName, type Slot } from './plan';
import type { TicketText } from './quality';

function labelled(slot: Slot, texts: ReadonlyMap<string, TicketText>): LabelledTicket {
    const text = texts.get(slot.key);
    if (!text) throw new Error(`No text for ${slot.key}`);
    const { key, channel, plan, labels, hardCase } = slot;
    return { key, channel, plan, ...text, labels, hardCase };
}

export function assemble(
    set: SetName,
    texts: ReadonlyMap<string, TicketText>,
): DemoDataset | LabelledSet {
    if (set !== 'demo') {
        return LabelledSet.parse({
            tickets: planSet(set).map((slot) => labelled(slot, texts)),
        });
    }
    const { customers, slots } = planDemo();
    return DemoDataset.parse({
        customers,
        tickets: slots.map((slot) => ({
            ...labelled(slot, texts),
            id: slot.id,
            customerId: slot.customerId,
            status: slot.status,
            createdMinutesAgo: slot.createdMinutesAgo,
            resolvedMinutesAgo: slot.resolvedMinutesAgo,
        })),
    });
}
