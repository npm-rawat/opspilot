import { DOCUMENT } from '@angular/common';
import { computed, inject, Injectable, signal } from '@angular/core';

export type ThemeChoice = 'light' | 'dark' | 'system';
const KEY = 'ops.theme';

/** Follows the system theme until the person picks one, and remembers the pick. */
@Injectable({ providedIn: 'root' })
export class Theme {
    private readonly document = inject(DOCUMENT);
    private readonly media = this.document.defaultView?.matchMedia?.(
        '(prefers-color-scheme: dark)',
    );
    private readonly systemDark = signal(this.media?.matches ?? false);
    private readonly picked = signal<ThemeChoice>(this.stored());

    readonly choice = this.picked.asReadonly();
    readonly dark = computed(() => {
        const choice = this.picked();
        return choice === 'system' ? this.systemDark() : choice === 'dark';
    });

    constructor() {
        this.media?.addEventListener?.('change', (event) =>
            this.systemDark.set(event.matches),
        );
        this.paint();
    }

    toggle(): void {
        this.set(this.dark() ? 'light' : 'dark');
    }

    set(choice: ThemeChoice): void {
        this.picked.set(choice);
        const storage = this.document.defaultView?.localStorage;
        if (choice === 'system') storage?.removeItem(KEY);
        else storage?.setItem(KEY, choice);
        this.paint();
    }

    private stored(): ThemeChoice {
        const value = this.document.defaultView?.localStorage.getItem(KEY);
        return value === 'light' || value === 'dark' ? value : 'system';
    }

    private paint(): void {
        const choice = this.picked();
        const root = this.document.documentElement;
        if (choice === 'system') delete root.dataset['theme'];
        else root.dataset['theme'] = choice;
    }
}
