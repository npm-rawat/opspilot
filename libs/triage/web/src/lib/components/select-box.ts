import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Icon } from '@opspilot/shared/ui';

export type Picked = 'true' | 'false' | 'mixed';

/**
 * Whether all, none or some of these tickets are selected. With a limit on the
 * selection, "all" is as many as it allows.
 */
export function pickedState(
    tickets: readonly { id: string }[],
    selected: ReadonlySet<string>,
    limit = Infinity,
): Picked {
    const picked = tickets.filter((t) => selected.has(t.id)).length;
    if (!picked) return 'false';
    return picked >= Math.min(tickets.length, limit) ? 'true' : 'mixed';
}

/** The round box that selects one ticket, or all of them. */
@Component({
    selector: 'ops-select-box',
    imports: [Icon],
    template: `
        <button
            type="button"
            role="checkbox"
            [attr.aria-checked]="checked()"
            [attr.aria-label]="label()"
            [attr.aria-disabled]="blocked() || null"
            (click)="flip.emit()"
        >
            @if (checked() === 'true') {
                <ops-icon name="check" />
            }
        </button>
    `,
    styles: `
        :host {
            display: grid;
        }

        button {
            display: grid;
            place-items: center;
            width: 22px;
            height: 22px;
            padding: 0;
            border: 1.5px solid var(--ops-muted);
            border-radius: 50%;
            background: none;
            color: #fff;
            cursor: pointer;
        }

        ops-icon {
            width: 14px;
            height: 14px;
        }

        button[aria-checked='true'],
        button[aria-checked='mixed'] {
            border-color: var(--ops-accent);
            background: var(--ops-accent);
        }

        button[aria-disabled='true'] {
            opacity: 0.35;
            cursor: not-allowed;
        }

        /* Some picked, not all: a dash. */
        button[aria-checked='mixed']::after {
            content: '';
            width: 10px;
            height: 2px;
            border-radius: 2px;
            background: currentcolor;
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SelectBox {
    readonly checked = input.required<Picked>();
    readonly label = input.required<string>();
    /** No more can be selected; the list says why. */
    readonly blocked = input(false);
    readonly flip = output<void>();
}
