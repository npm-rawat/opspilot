import { ChangeDetectionStrategy, Component, effect, input, signal } from '@angular/core';

const TICK_MS = 18;

/** Typing is decoration, so it runs only under full animation. */
const still = () => document.documentElement.dataset['motion'] !== 'full';

/**
 * Writes its text out as if it were being typed. Screen readers get the whole
 * text at once, and the space it needs is held from the start.
 */
@Component({
    selector: 'ops-typed',
    template: `
        @if (length() < text().length) {
            <span class="spoken">{{ text() }}</span>
            <span aria-hidden="true"
                >{{ text().slice(0, length()) }}<i class="caret"></i
                ><span class="rest">{{ text().slice(length()) }}</span></span
            >
        } @else {
            {{ text() }}
        }
    `,
    styles: `
        /* Read out, never seen. */
        .spoken {
            position: absolute;
            width: 1px;
            height: 1px;
            overflow: hidden;
            clip-path: inset(50%);
            white-space: nowrap;
        }

        .rest {
            visibility: hidden;
        }

        .caret {
            display: inline-block;
            width: 2px;
            height: 1em;
            margin-right: -2px;
            background: var(--ops-accent);
            vertical-align: text-bottom;
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TypedText {
    readonly text = input.required<string>();
    /** False shows the text at once. */
    readonly typing = input(false);
    /** Waits this long before the first letter, to follow another line. */
    readonly delay = input(0);

    protected readonly length = signal(Number.MAX_SAFE_INTEGER);

    constructor() {
        effect((onCleanup) => {
            const end = this.text().length;
            if (!this.typing() || still()) return this.length.set(end);
            this.length.set(0);
            let wait = this.delay() / TICK_MS;
            const timer = setInterval(() => {
                if (wait-- > 0) return;
                this.length.update((n) => n + 1);
                if (this.length() >= end) clearInterval(timer);
            }, TICK_MS);
            onCleanup(() => clearInterval(timer));
        });
    }
}
