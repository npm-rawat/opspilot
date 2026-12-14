import { editRatio } from './edit-ratio';

describe('editRatio', () => {
    it('is the edit distance over the longer text', () => {
        expect(editRatio('same', 'same')).toBe(0);
        expect(editRatio('', '')).toBe(0);
        expect(editRatio('', 'new')).toBe(1);
        expect(editRatio('kitten', 'sitting')).toBeCloseTo(3 / 7);
    });
});
