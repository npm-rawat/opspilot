import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Thin line icons, drawn on a 24px grid. */
const PATHS = {
    plane: 'M21 3 3 10.5l7.5 3L13.5 21ZM21 3 10.5 13.5',
    planeCheck: 'M17 2.5 2.5 8.5l6 2.5 2.5 6ZM17 2.5 8.5 11M13.5 18l3 3 5.5-6',
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM20 20l-4-4',
    help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 16.5v.1',
    moon: 'M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10Z',
    sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19m0-14-1.5 1.5m-11 11L5 19',
    undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
    reset: 'M4 12a8 8 0 1 0 2.5-5.8M4 4v5h5',
    logout: 'M9 4H5v16h4M15 8l4 4-4 4M19 12H9',
    link: 'M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.7-5.7l-1.5 1.5M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5',
    wand: 'm4 20 11-11M15 3v3M21 9h-3M19.500 4.500l-2 2M7 4v4M5 6h4',
    spark: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z',
    list: 'M4 6h16M4 12h16M4 18h16',
    chart: 'M4 20h16M7 16v-5M12 16V5M17 16V9',
    board: 'M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v13h-4z',
    chevron: 'm7 10 5 5 5-5',
    close: 'M6 6l12 12M18 6 6 18',
    stop: 'M7 7h10v10H7z',
    back: 'm15 5-7 7 7 7',
    check: 'm5 12 5 5 9-10',
    expand: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7',
    gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM10 3h4l.5 2.5 2 1.2 2.4-.9 2 3.4-1.9 1.7v2.2l1.9 1.7-2 3.4-2.4-.9-2 1.2L14 21h-4l-.5-2.5-2-1.2-2.4.9-2-3.4L5 13.100v-2.2L3.100 9.200l2-3.4 2.4.9 2-1.2Z',
} as const;

export type IconName = keyof typeof PATHS;

@Component({
    selector: 'ops-icon',
    template: `<svg viewBox="0 0 24 24" aria-hidden="true">
        <path [attr.d]="path()" />
    </svg>`,
    styles: `
        :host {
            display: inline-flex;
            flex: none;
            width: 17px;
            height: 17px;
        }

        svg {
            width: 100%;
            height: 100%;
            fill: none;
            stroke: currentColor;
            stroke-width: 1.8;
            stroke-linecap: round;
            stroke-linejoin: round;
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Icon {
    readonly name = input.required<IconName>();
    protected readonly path = computed(() => PATHS[this.name()]);
}
