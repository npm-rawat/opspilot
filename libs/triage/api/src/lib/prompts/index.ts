import { classifyV1 } from './classify/v1';
import { classifyV2 } from './classify/v2';
import { draftV1 } from './draft/v1';
import type { ClassifyPrompt, DraftPrompt } from './types';

export * from './types';

const CLASSIFY: Readonly<Record<string, ClassifyPrompt>> = {
    v1: classifyV1,
    v2: classifyV2,
};

/** The version named by `PROMPT_CLASSIFY`. An unknown name stops the start-up. */
export function classifyPrompt(version: string): ClassifyPrompt {
    if (!Object.hasOwn(CLASSIFY, version)) {
        throw new Error(
            `Unknown classify prompt "${version}". Known: ${Object.keys(CLASSIFY).join(', ')}`,
        );
    }
    return CLASSIFY[version];
}

const DRAFT: Readonly<Record<string, DraftPrompt>> = { v1: draftV1 };

/** The version named by `PROMPT_DRAFT`. An unknown name stops the start-up. */
export function draftPrompt(version: string): DraftPrompt {
    if (!Object.hasOwn(DRAFT, version)) {
        throw new Error(
            `Unknown draft prompt "${version}". Known: ${Object.keys(DRAFT).join(', ')}`,
        );
    }
    return DRAFT[version];
}
