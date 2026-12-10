/**
 * Classification prompt, version 2: version 1, plus the words of the message that
 * show how serious it is, which AI Lens highlights.
 */
import type { ClassifyPrompt } from '../types';
import { classifyV1 } from './v1';

/** One per example of version 1, in order, copied from that example's message. */
const HIGHLIGHTS = [
    'dozens of team members unable to log in',
    "the UI just won't let me add their email",
    'my Chrome tab hits 2 GB and crashes after a few minutes',
    'I was still charged for this month',
];

const INSTRUCTION =
    'highlight: copy word for word, from the message, the one phrase (at most 20 words) that best shows what the customer needs and how serious it is. Never rephrase it.';

let example = 0;
const system = classifyV1.system
    .split('\n')
    .flatMap((line) => {
        if (line.startsWith('confidence:')) return [line, INSTRUCTION];
        if (!line.startsWith('{"reasoning"')) return [line];
        return [
            JSON.stringify({ ...JSON.parse(line), highlight: HIGHLIGHTS[example++] }),
        ];
    })
    .join('\n');

export const classifyV2: ClassifyPrompt = {
    ...classifyV1,
    version: 'v2',
    system,
    highlights: true,
};
