const SIZE = 32;
const FRAME_MS = 100;

/**
 * Turns the tab icon. Not every browser plays an animated icon file, so the
 * frames are cut from one strip and swapped in turn.
 */
export function animateFavicon(doc: Document = document): void {
    const view = doc.defaultView;
    const link = doc.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!view || !link) return;
    const still = link.href;
    const strip = new view.Image();
    strip.onload = () => {
        const canvas = doc.createElement('canvas');
        canvas.width = canvas.height = SIZE;
        const context = canvas.getContext('2d');
        if (!context) return;
        const frames = Array.from({ length: strip.width / SIZE }, (_, index) => {
            context.clearRect(0, 0, SIZE, SIZE);
            context.drawImage(strip, -index * SIZE, 0);
            return canvas.toDataURL();
        });
        let index = 0;
        view.setInterval(() => {
            if (doc.hidden) return;
            // Turns only under full animation, as chosen in Settings.
            if (doc.documentElement.dataset['motion'] !== 'full') {
                if (link.href !== still) link.href = still;
                return;
            }
            link.href = frames[index];
            index = (index + 1) % frames.length;
        }, FRAME_MS);
    };
    strip.src = 'favicon-frames.png';
}
