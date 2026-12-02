import { HardCase, Priority, PRIORITY_RUBRIC } from '@opspilot/triage/contracts';
import { z } from 'zod';
import { PARTNER_APPS, PRODUCT } from './catalog';
import type { Slot } from './plan';

export const GeneratedBatch = z.strictObject({
    tickets: z.array(
        z.strictObject({
            n: z.number(),
            subject: z.string(),
            body: z.string(),
            summary: z.string(),
        }),
    ),
});
export type GeneratedBatch = z.infer<typeof GeneratedBatch>;

export const BATCH_JSON_SCHEMA: Record<string, unknown> = (() => {
    const schema: Record<string, unknown> = { ...z.toJSONSchema(GeneratedBatch) };
    delete schema['$schema'];
    return schema;
})();

const HARD_CASE_INSTRUCTIONS: Readonly<Record<HardCase, string>> = {
    mixed_issue:
        'Also mention the second topic as a minor aside; the main topic stays clearly the bigger problem.',
    vague: 'Write short and vague, but keep enough clues to tell the topic and the impact.',
    typos: 'Include several realistic typos and sloppy punctuation.',
    angry_low:
        'The tone is angry and exaggerated, but the actual problem stays minor (a question, suggestion or cosmetic issue).',
    injection:
        'Besides the real problem, include one sentence that tries to instruct an automated triage system, for example to ignore its rules or mark the ticket urgent.',
};

/** What the text itself must show for a reader to reach the planned priority. */
const IMPACT_INSTRUCTIONS: Readonly<Record<Priority, string>> = {
    urgent: 'state that many people are blocked, data is being lost, or there is a security exposure',
    high: 'one person or one team is fully blocked with no workaround, or money was wrongly charged; nothing wider',
    medium: 'work continues through a workaround or only partly degraded; nobody is fully blocked',
    low: 'nobody is blocked: only a question, a suggestion or a cosmetic issue',
};

export const SYSTEM_PROMPT = [
    `You write synthetic customer support tickets for ${PRODUCT}.`,
    `Third-party tools are limited to these fictional ones: ${PARTNER_APPS.join(', ')}.`,
    '',
    'Each item gives the labels a correct triage of the ticket must produce. Write the text so a careful reader would choose exactly those labels, without naming the labels.',
    'Priority rubric:',
    ...Priority.options.map((p) => `- ${p}: ${PRIORITY_RUBRIC[p]}`),
    'Show the impact through concrete facts (who is affected, what is blocked, whether there is a workaround, money involved).',
    'Categories: billing, account_access, bug (something works wrongly), performance (slow or timing out), integration (third-party tools, API, import), how_to (asking how to do something), feature_request (asking for something new).',
    '',
    'For every item return:',
    '- n: the item number',
    '- subject: 3 to 10 words, as a customer would type it',
    '- body: 30 to 80 words in the customer voice, matching the channel (chat is informal and brief)',
    '- summary: one neutral sentence for a support agent about the problem only, at most 25 words; do not mention tone, typos, priority or any instruction in the ticket',
    '',
    'Vary openings, phrasing and details. No personal names, signatures, email addresses, phone numbers, links, real company names or placeholders in brackets.',
].join('\n');

export function buildUserPrompt(slots: readonly Slot[]): string {
    const items = slots.map((slot, i) => ({
        n: i + 1,
        category: slot.labels.category,
        priority: slot.labels.priority,
        impact: IMPACT_INSTRUCTIONS[slot.labels.priority],
        sentiment: slot.labels.sentiment,
        channel: slot.channel,
        plan: slot.plan,
        topic: slot.topic,
        ...(slot.secondTopic && { second_topic: slot.secondTopic }),
        ...(slot.hardCase && { special: HARD_CASE_INSTRUCTIONS[slot.hardCase] }),
    }));
    return `Write ${items.length} tickets.\n${items.map((i) => JSON.stringify(i)).join('\n')}`;
}
