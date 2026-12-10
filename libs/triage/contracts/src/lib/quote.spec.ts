import { keyQuote, quoteFor } from './quote';

describe('keyQuote', () => {
    it('marks the clause that says how bad it is', () => {
        const quote = keyQuote(
            'Hi team. Since today we are completely blocked, and a review is at noon.',
        );
        expect(quote?.mark).toBe('Since today we are completely blocked');
    });

    it('keeps the whole sentence together', () => {
        const quote = keyQuote('I open the app, then it crashes.');
        expect(`${quote?.before}${quote?.mark}${quote?.after}`).toBe(
            'I open the app, then it crashes.',
        );
        expect(quote?.mark).toBe('then it crashes.');
    });

    it('marks nothing when no word stands out', () => {
        expect(keyQuote('Love the new colours.')?.mark).toBe('');
    });

    it('has nothing to quote from an empty message', () => {
        expect(keyQuote('')).toBeNull();
    });
});

describe('quoteFor', () => {
    const body = 'I’m new here. I would like to know the keyboard shortcuts. Thanks.';

    it('marks the words the model picked', () => {
        expect(quoteFor(body, 'know the keyboard shortcuts')).toEqual({
            before: 'I would like to ',
            mark: 'know the keyboard shortcuts',
            after: '.',
        });
    });

    it('forgives quote marks and capitals', () => {
        expect(quoteFor(body, '"i\'m new here."')?.mark).toBe('I’m new here.');
    });

    it('falls back to the keyword rule when the words are not in the message', () => {
        const text = 'Hello. The export failed.';
        expect(quoteFor(text, 'nothing like this')).toEqual(keyQuote(text));
        expect(quoteFor(text, null)).toEqual(keyQuote(text));
    });
});
