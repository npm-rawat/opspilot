import type { TicketDetail } from '@opspilot/triage/contracts';
import { LABEL_FIELDS, valueText } from './labels';
import { age } from './time';

export interface HistoryEvent {
    key: string;
    text: string;
}

const event = (key: string, text = key): HistoryEvent => ({ key, text });

/** The labelling steps, as far as the current labels record them. */
function labelling({ triage }: TicketDetail): HistoryEvent[] {
    if (!triage) return [];
    const events = [
        event(
            triage.confidence === null
                ? 'Labelled without the AI'
                : `AI labelled it with ${Math.round(triage.confidence * 100)}% confidence`,
        ),
    ];
    for (const { key, name } of LABEL_FIELDS) {
        const change = triage.overrides?.[key];
        if (change) {
            events.push(
                event(
                    `Agent changed ${name.toLowerCase()}: ${valueText(key, change.from)} → ${valueText(key, change.to)}`,
                ),
            );
        }
    }
    if (triage.approvedBy) {
        events.push(
            event(
                `Approved by ${triage.approvedBy === 'autopilot' ? 'autopilot' : 'an agent'}`,
            ),
        );
    }
    return events;
}

/** What has happened to a ticket, oldest first. */
export function ticketHistory(ticket: TicketDetail): HistoryEvent[] {
    const { createdAt, resolvedAt, reopenedAt, messages } = ticket;
    const timed = messages
        .filter((message) => message.author === 'agent')
        .map((message) => ({
            at: message.createdAt,
            key: message.id,
            text: `${message.authorName ?? 'Support agent'} replied ${age(message.createdAt)} ago`,
        }));
    if (reopenedAt) {
        timed.push({
            at: reopenedAt,
            key: reopenedAt,
            text: `Reopened by an admin ${age(reopenedAt)} ago`,
        });
    }
    timed.sort((a, b) => a.at.localeCompare(b.at));

    return [
        event('received', `Received ${age(createdAt)} ago`),
        ...labelling(ticket),
        ...timed.map(({ key, text }) => ({ key, text })),
        ...(resolvedAt ? [event('resolved', `Resolved ${age(resolvedAt)} ago`)] : []),
    ];
}
