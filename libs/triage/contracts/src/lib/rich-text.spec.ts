import { attachmentIds, docText, isRichDoc, textDoc } from './rich-text';

const ID = '11111111-1111-4111-8111-111111111111';
const paragraph = (text: string, marks?: object[]) => ({
    type: 'paragraph',
    content: [{ type: 'text', text, marks }],
});
const doc = (...content: object[]) => ({ type: 'doc', content });

describe('rich text', () => {
    it('accepts what the editor writes', () => {
        const link = [{ type: 'link', attrs: { href: 'https://example.com' } }];
        const image = { type: 'image', attrs: { src: `attachment:${ID}` } };
        expect(isRichDoc(doc(paragraph('hi', link), image))).toBe(true);
    });

    it('rejects unknown nodes and addresses that could run or track', () => {
        const script = [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }];
        expect(isRichDoc(doc({ type: 'iframe' }))).toBe(false);
        expect(isRichDoc(doc(paragraph('x', script)))).toBe(false);
        expect(
            isRichDoc(
                doc({ type: 'image', attrs: { src: 'https://example.com/a.png' } }),
            ),
        ).toBe(false);
        expect(isRichDoc({ type: 'paragraph' })).toBe(false);
    });

    it('turns text into a doc and back', () => {
        const text = 'Hi Asha,\n\nOne line\nand another.';
        expect(docText(textDoc(text))).toBe(text);
    });

    it('lists the files a doc shows', () => {
        const table = {
            type: 'table',
            content: [{ type: 'video', attrs: { src: `attachment:${ID}` } }],
        };
        expect(attachmentIds(doc(table))).toEqual([ID]);
    });
});
