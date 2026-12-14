import { textDoc } from '@opspilot/triage/contracts';
import { textParts } from './text-parts';

describe('textParts', () => {
    it('corrects the words and keeps the shape and the spacing', () => {
        const doc = textDoc('helo \n\nwrold');
        const parts = textParts(doc);
        expect(parts.texts).toEqual(['helo ', 'wrold']);

        const fixed = parts.apply(['Hello', 'world']);
        expect(textParts(fixed).texts).toEqual(['Hello ', 'world']);
        expect(textParts(doc).texts).toEqual(['helo ', 'wrold']);
    });

    it('leaves code alone', () => {
        const parts = textParts({
            type: 'doc',
            content: [
                { type: 'codeBlock', content: [{ type: 'text', text: 'npm i' }] },
                {
                    type: 'paragraph',
                    content: [{ type: 'text', text: 'x', marks: [{ type: 'code' }] }],
                },
            ],
        });
        expect(parts.texts).toEqual([]);
    });
});
