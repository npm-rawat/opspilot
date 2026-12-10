import { HighlightedTriageOutput } from '@opspilot/triage/contracts';
import { classifyPrompt } from '../index';

describe('classify prompt v2', () => {
    const prompt = classifyPrompt('v2');
    const lines = prompt.system.split('\n');
    const examples = lines
        .filter((line) => line.startsWith('{"reasoning"'))
        .map((line) => HighlightedTriageOutput.parse(JSON.parse(line)));

    it('asks for a highlight', () => {
        expect(prompt.highlights).toBe(true);
        expect(prompt.system).toContain('highlight: copy word for word');
    });

    it('shows highlights copied word for word from the example messages', () => {
        expect(examples).toHaveLength(4);
        for (const { highlight } of examples) {
            expect(lines.some((l) => !l.startsWith('{') && l.includes(highlight))).toBe(
                true,
            );
        }
    });
});
