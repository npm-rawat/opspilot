import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Icon } from '@opspilot/shared/ui';

/**
 * The AI Lens switch, drawn as an iOS one with its name in the track. While it is
 * on, the colours of Apple Intelligence flow under the name and glow around it.
 * Only transforms and opacity move, so it stays cheap.
 */
@Component({
    selector: 'ops-lens-switch',
    imports: [Icon],
    template: `
        <button
            type="button"
            role="switch"
            [attr.aria-checked]="on()"
            (click)="toggled.emit()"
        >
            <span class="trail" aria-hidden="true"><i class="flow"></i></span>
            <span class="name">AI Lens</span>
            <span class="knob" aria-hidden="true"><ops-icon name="spark" /></span>
        </button>
    `,
    styles: `
        :host {
            display: inline-flex;
            margin-left: auto;
            border-radius: 40px;
        }

        button {
            --slide: 0.4s var(--ops-spring);
            position: relative;
            width: 132px;
            height: 36px;
            padding: 0;
            border: 0;
            border-radius: 40px;
            background: var(--ops-soft);
            color: var(--ops-text);
            font-size: 13px;
            font-weight: 600;
            cursor: pointer;
            transition: box-shadow 0.3s ease;
        }

        .trail {
            position: absolute;
            inset: 0;
            overflow: hidden;
            border-radius: inherit;
            opacity: 0;
            transition: opacity 0.3s ease;
        }

        /* Twice the track, holding the colours twice over, so it loops unseen. */
        .flow {
            position: absolute;
            inset: 0 -100% 0 0;
            background: linear-gradient(
                    90deg,
                    #0a84ff,
                    #7d5cff,
                    #bf5af2,
                    #ff375f,
                    #ff8a3d,
                    #ff375f,
                    #bf5af2,
                    #0a84ff
                )
                0 0 / 50% 100%;
        }

        .name {
            position: absolute;
            top: 50%;
            left: 50%;
            translate: calc(-50% + 20px) -50%;
            white-space: nowrap;
            transition: translate var(--slide);
        }

        /* The wide knob of iOS, which stretches while pressed. */
        .knob {
            position: absolute;
            top: 2px;
            left: 2px;
            display: grid;
            place-items: center;
            width: 42px;
            height: 32px;
            border-radius: 32px;
            background: #fff;
            box-shadow: 0 3px 8px #0000002e;
            color: #8e8e93;
            transition:
                translate var(--slide),
                width 0.2s var(--ops-ios),
                color 0.3s ease;
        }

        button:active .knob {
            width: 50px;
        }

        ops-icon {
            width: 16px;
            height: 16px;
        }

        [aria-checked='true'] {
            box-shadow:
                -6px 0 16px -4px #0a84ff80,
                0 0 16px -2px #bf5af280,
                6px 0 16px -4px #ff375f80;
            color: #fff;

            .trail {
                opacity: 1;
            }

            .flow {
                animation: flow 3.6s linear infinite;
            }

            .name {
                translate: calc(-50% - 20px) -50%;
            }

            .knob {
                translate: 86px 0;
                color: #bf5af2;
            }
        }

        [aria-checked='true']:active .knob {
            translate: 78px 0;
        }

        @keyframes flow {
            to {
                transform: translateX(-50%);
            }
        }

        /* Slower devices keep the colour, without the movement or the glow. */
        :host-context(html[data-motion='lite']) {
            button {
                box-shadow: none;
            }

            .flow {
                animation: none;
            }
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LensSwitch {
    readonly on = input.required<boolean>();
    readonly toggled = output<void>();
}
