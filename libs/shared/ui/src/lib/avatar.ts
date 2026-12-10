import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Preferences } from './preferences';

/** The person's photo, or their initials. Size it with width and height. */
@Component({
    selector: 'ops-avatar',
    template: `
        @if (preferences.profile().photo; as photo) {
            <img [src]="photo" alt="" />
        } @else {
            {{ initials() }}
        }
    `,
    styles: `
        :host {
            display: grid;
            place-items: center;
            flex: none;
            width: 38px;
            height: 38px;
            overflow: hidden;
            border-radius: 50%;
            background: linear-gradient(160deg, #32ade6, var(--ops-accent));
            color: #fff;
            font-size: 13px;
            font-weight: 700;
        }

        img {
            width: 100%;
            height: 100%;
            object-fit: cover;
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Avatar {
    protected readonly preferences = inject(Preferences);
    protected readonly initials = computed(() =>
        this.preferences
            .displayName()
            .split(/\s+/)
            .slice(0, 2)
            .map((word) => word.charAt(0).toUpperCase())
            .join(''),
    );
}
