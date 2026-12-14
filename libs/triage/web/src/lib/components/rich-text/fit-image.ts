/** Longest sides tried in turn, the sharpest first. */
const SIDES = [2000, 1400, 1000];
const QUALITY = 0.85;

/**
 * Redraws an image that is over the upload limit until it fits, so that an ordinary
 * photo or screenshot can be attached. A GIF is left alone, because redrawing it
 * would lose the animation. Returns the file as it was when nothing fits.
 */
export async function fitImage(file: File, limit: number): Promise<File> {
    if (file.size <= limit || file.type === 'image/gif') return file;
    const picture = await createImageBitmap(file);
    try {
        for (const side of SIDES) {
            const scale = Math.min(1, side / Math.max(picture.width, picture.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(picture.width * scale);
            canvas.height = Math.round(picture.height * scale);
            canvas
                .getContext('2d')
                ?.drawImage(picture, 0, 0, canvas.width, canvas.height);
            const blob = await new Promise<Blob | null>((resolve) =>
                canvas.toBlob(resolve, 'image/webp', QUALITY),
            );
            if (blob && blob.size <= limit) {
                // A browser that cannot write WebP answers with a PNG.
                const extension = blob.type.split('/')[1];
                const name = `${file.name.replace(/\.[^.]*$/, '')}.${extension}`;
                return new File([blob], name, { type: blob.type });
            }
        }
        return file;
    } finally {
        picture.close();
    }
}
