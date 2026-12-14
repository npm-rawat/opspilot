import { fitImage } from './fit-image';

const LIMIT = 100;
const image = (size: number, type = 'image/png') =>
    new File([new Uint8Array(size)], 'shot.png', { type });

/** jsdom draws nothing, so the sizes of the redrawn pictures are given. */
function redraws(...sizes: number[]) {
    vi.stubGlobal(
        'createImageBitmap',
        vi.fn(async () => ({ width: 4000, height: 3000, close: vi.fn() })),
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) =>
        done(new Blob([new Uint8Array(sizes.shift() ?? 0)], { type: 'image/webp' })),
    );
}

describe('fitImage', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('leaves a small image and a GIF as they are', async () => {
        const small = image(LIMIT);
        const gif = image(LIMIT + 1, 'image/gif');
        expect(await fitImage(small, LIMIT)).toBe(small);
        expect(await fitImage(gif, LIMIT)).toBe(gif);
    });

    it('redraws a large image smaller until it fits', async () => {
        redraws(150, 80);
        const fitted = await fitImage(image(500), LIMIT);
        expect(fitted).toMatchObject({
            name: 'shot.webp',
            type: 'image/webp',
            size: 80,
        });
    });

    it('gives the file back when nothing fits', async () => {
        redraws(300, 200, 150);
        const large = image(500);
        expect(await fitImage(large, LIMIT)).toBe(large);
    });
});
