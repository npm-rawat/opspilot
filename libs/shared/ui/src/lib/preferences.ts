import { DOCUMENT } from '@angular/common';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Session } from './session';

const CHOICES = {
    view: ['list', 'board'],
    pageSize: [10, 20, 50, 100],
    sort: ['-createdAt', 'createdAt', '-priority', 'priority'],
    motion: ['auto', 'full', 'lite', 'off'],
} as const;

export interface Settings {
    view: (typeof CHOICES.view)[number];
    pageSize: (typeof CHOICES.pageSize)[number];
    sort: (typeof CHOICES.sort)[number];
    motion: (typeof CHOICES.motion)[number];
    lens: boolean;
    /** The confidence autopilot starts with, in percent. */
    autopilotLimit: number;
}

export interface Profile {
    name: string;
    /** A small data URL, or empty. */
    photo: string;
}

const DEFAULTS: Settings = {
    view: 'list',
    pageSize: 20,
    sort: '-createdAt',
    motion: 'auto',
    lens: false,
    autopilotLimit: 90,
};
const SETTINGS_KEY = 'ops.settings';
const PROFILES_KEY = 'ops.profiles';

/** Ignores anything stored that is no longer a valid choice. */
function valid(stored: Partial<Settings>): Settings {
    const settings = { ...DEFAULTS };
    for (const key of Object.keys(CHOICES) as (keyof typeof CHOICES)[]) {
        if ((CHOICES[key] as readonly unknown[]).includes(stored[key])) {
            Object.assign(settings, { [key]: stored[key] });
        }
    }
    if (typeof stored.lens === 'boolean') settings.lens = stored.lens;
    const limit = stored.autopilotLimit;
    if (typeof limit === 'number' && limit >= 80 && limit <= 99) {
        settings.autopilotLimit = limit;
    }
    return settings;
}

/** What a person likes, remembered in this browser. */
@Injectable({ providedIn: 'root' })
export class Preferences {
    private readonly document = inject(DOCUMENT);
    private readonly session = inject(Session);
    private readonly saved = signal(valid(this.read(SETTINGS_KEY)));
    private readonly profiles = signal<Record<string, Profile>>(this.read(PROFILES_KEY));

    readonly settings = this.saved.asReadonly();

    /** Few cores or little memory: heavy effects would stutter. */
    private readonly weakDevice = (() => {
        const device = this.document.defaultView?.navigator as
            | (Navigator & { deviceMemory?: number })
            | undefined;
        return (
            (device?.hardwareConcurrency ?? 8) <= 4 || (device?.deviceMemory ?? 8) <= 4
        );
    })();

    /** The system asks for less motion; "auto" follows it. */
    private readonly reducedMotion = (() => {
        const query = this.document.defaultView?.matchMedia?.(
            '(prefers-reduced-motion: reduce)',
        );
        const reduced = signal(!!query?.matches);
        query?.addEventListener?.('change', () => {
            reduced.set(query.matches);
            this.paint();
        });
        return reduced;
    })();

    /** The animation level in use, with "auto" resolved for this device. */
    readonly motion = computed(() => {
        const { motion } = this.saved();
        if (motion !== 'auto') return motion;
        if (this.reducedMotion()) return 'off';
        return this.weakDevice ? 'lite' : 'full';
    });

    readonly profile = computed<Profile>(() => {
        const id = this.session.user()?.id ?? '';
        return this.profiles()[id] ?? { name: '', photo: '' };
    });
    /** The name the person chose, or the account's. */
    readonly displayName = computed(
        () => this.profile().name.trim() || (this.session.user()?.name ?? ''),
    );

    constructor() {
        this.paint();
    }

    update(change: Partial<Settings>): void {
        this.saved.update((before) => ({ ...before, ...change }));
        this.write(SETTINGS_KEY, this.saved());
        this.paint();
    }

    /** False when the browser has no room left to keep it. */
    updateProfile(change: Partial<Profile>): boolean {
        const id = this.session.user()?.id;
        if (!id) return false;
        const next = { ...this.profiles(), [id]: { ...this.profile(), ...change } };
        this.profiles.set(next);
        return this.write(PROFILES_KEY, next);
    }

    reset(): void {
        this.update(DEFAULTS);
    }

    private paint(): void {
        this.document.documentElement.dataset['motion'] = this.motion();
    }

    private read<T>(key: string): T {
        try {
            const stored = this.document.defaultView?.localStorage.getItem(key);
            return (JSON.parse(stored ?? 'null') ?? {}) as T;
        } catch {
            return {} as T;
        }
    }

    private write(key: string, value: unknown): boolean {
        try {
            this.document.defaultView?.localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch {
            return false;
        }
    }
}
