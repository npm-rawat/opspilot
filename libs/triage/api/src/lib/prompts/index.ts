import { classifyV1 } from './classify/v1';
import { classifyV2 } from './classify/v2';
import type { ClassifyPrompt } from './types';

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
