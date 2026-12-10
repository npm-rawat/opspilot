import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Icon } from '@opspilot/shared/ui';

/**
 * The AI Lens slider: its name sits in the track, and while it is on the trail
 * behind the knob flows with colour and sparks. Only transforms and opacity move,
 * so it stays cheap.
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
            <span class="trail" aria-hidden="true">
                <i class="flow"></i>
                <i class="sparks"></i>
                <i class="sparks far"></i>
            </span>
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
            --slide: 0.45s var(--ops-spring);
            position: relative;
            width: 136px;
            height: 38px;
            padding: 0;
            border: 0;
            border-radius: 40px;
            background: #78788040;
            box-shadow: inset 0 0 0 1px var(--ops-line);
            color: inherit;
            font: var(--mat-sys-label-large);
            cursor: pointer;
            transition:
                box-shadow 0.3s ease,
                scale 0.16s var(--ops-spring);
        }

        button:active {
            scale: 0.95;
        }

        .trail,
        i {
            position: absolute;
            inset: 0;
        }

        .trail {
            overflow: hidden;
            border-radius: inherit;
            clip-path: inset(0 100% 0 0 round 40px);
            transition: clip-path var(--slide);
        }

        .flow {
            right: -100%;
            background: linear-gradient(
                    90deg,
                    #4f46e5,
                    #9333ea,
                    #db2777,
                    #0284c7,
                    #4f46e5
                )
                0 0 / 50% 100%;
        }

        /* Dots repeat every 68px, so moving them 68px loops without a jump. */
        .sparks {
            left: -68px;
            background:
                radial-gradient(circle at 9px 7px, #fff 1.3px, #fff0 2.4px),
                radial-gradient(circle at 31px 31px, #fff 1px, #fff0 2px),
                radial-gradient(circle at 52px 6px, #fff 1.6px, #fff0 2.8px);
            background-size: 68px 100%;
        }

        .far {
            left: -102px;
            opacity: 0.5;
            translate: 0 2px;
        }

        .name {
            position: absolute;
            top: 50%;
            left: 50%;
            translate: calc(-50% + 15px) -50%;
            white-space: nowrap;
            transition: translate var(--slide);
        }

        .knob {
            position: absolute;
            top: 4px;
            left: 4px;
            display: grid;
            place-items: center;
            width: 30px;
            height: 30px;
            border-radius: 50%;
            background: #fff;
            box-shadow: 0 2px 7px #0005;
            color: #8e8e93;
            transition:
                transform var(--slide),
                color 0.3s ease;
        }

        ops-icon {
            width: 15px;
            height: 15px;
            transition: rotate var(--slide);
        }

        [aria-checked='true'] {
            box-shadow:
                0 0 0 1px #ffffff55,
                0 0 20px #9333ea99;
            color: #fff;
            text-shadow: 0 1px 3px #0006;

            .trail {
                clip-path: inset(0 0 0 0 round 40px);
            }

            .flow {
                animation: flow 2.2s linear infinite;
            }

            .sparks {
                animation:
                    drift 1.1s linear infinite,
                    twinkle 0.9s ease-in-out infinite alternate;
            }

            .far {
                animation-duration: 2s, 1.3s;
            }

            .name {
                translate: calc(-50% - 15px) -50%;
            }

            .knob {
                transform: translateX(98px);
                color: #9333ea;
            }

            .knob::after {
                content: '';
                position: absolute;
                inset: 0;
                border: 2px solid #fff;
                border-radius: 50%;
                opacity: 0;
                animation: burst 0.7s ease-out 0.15s;
            }

            ops-icon {
                rotate: 180deg;
            }
        }

        @keyframes flow {
            to {
                transform: translateX(-50%);
            }
        }

        @keyframes drift {
            to {
                transform: translateX(68px);
            }
        }

        @keyframes twinkle {
            from {
                opacity: 0.25;
            }
        }

        @keyframes burst {
            from {
                opacity: 1;
            }

            to {
                opacity: 0;
                transform: scale(2.2);
            }
        }

        /* Slower devices keep the colour, without the movement. */
        :host-context(html[data-motion='lite']) {
            .flow {
                animation: none;
            }

            .sparks {
                display: none;
            }
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LensSwitch {
    readonly on = input.required<boolean>();
    readonly toggled = output<void>();
}
