import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
    Avatar,
    Icon,
    Preferences,
    Segmented,
    Session,
    type Settings,
    Theme,
    type ThemeChoice,
} from '@opspilot/shared/ui';
import { Dropdown } from '@opspilot/shared/ui/dropdown';
import { AiQuota } from './ai-quota';

const THEMES = [
    { value: 'light', text: 'Light' },
    { value: 'dark', text: 'Dark' },
    { value: 'system', text: 'System' },
];
const MOTIONS = [
    { value: 'auto', text: 'Auto' },
    { value: 'full', text: 'Full' },
    { value: 'lite', text: 'Lite' },
    { value: 'off', text: 'Off' },
];
const VIEWS = [
    { value: 'list', text: 'List' },
    { value: 'board', text: 'Team board' },
];
const SIZES = ['10', '20', '50', '100'].map((n) => ({ value: n, text: n }));
const SORTS = [
    { value: '-createdAt', text: 'Newest first' },
    { value: 'createdAt', text: 'Oldest first' },
    { value: '-priority', text: 'Highest priority' },
    { value: 'priority', text: 'Lowest priority' },
];

/** The side of the square a photo is shrunk to. */
const PHOTO_SIZE = 160;

@Component({
    selector: 'ops-settings',
    imports: [DatePipe, RouterLink, Avatar, Icon, Dropdown, Segmented, AiQuota],
    templateUrl: './settings.html',
    styleUrl: './settings.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsPage {
    private readonly session = inject(Session);
    private readonly router = inject(Router);

    protected readonly preferences = inject(Preferences);
    protected readonly theme = inject(Theme);
    protected readonly user = this.session.user;
    protected readonly endsAt = this.session.expiresAt;
    protected readonly problem = signal('');

    protected readonly themes = THEMES;
    protected readonly motions = MOTIONS;
    protected readonly views = VIEWS;
    protected readonly sizes = SIZES;
    protected readonly sorts = SORTS;

    protected setTheme(choice: string): void {
        this.theme.set(choice as ThemeChoice);
    }

    protected set<K extends keyof Settings>(key: K, value: unknown): void {
        this.preferences.update({ [key]: value as Settings[K] });
    }

    protected rename(name: string): void {
        this.preferences.updateProfile({ name });
    }

    protected async choosePhoto(input: HTMLInputElement): Promise<void> {
        const file = input.files?.[0];
        input.value = '';
        if (!file) return;
        this.problem.set('');
        try {
            const photo = await shrink(file);
            if (!this.preferences.updateProfile({ photo })) {
                this.problem.set('This browser has no room to keep the photo.');
            }
        } catch {
            this.problem.set('That file could not be read as an image.');
        }
    }

    protected removePhoto(): void {
        this.preferences.updateProfile({ photo: '' });
    }

    protected reset(): void {
        this.preferences.reset();
        this.theme.set('system');
    }

    protected signOut(): void {
        this.session.signOut();
        void this.router.navigate(['/login']);
    }
}

/** Crops the middle square and shrinks it, so it is small enough to keep. */
async function shrink(file: File): Promise<string> {
    const image = await createImageBitmap(file);
    const side = Math.min(image.width, image.height);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = PHOTO_SIZE;
    canvas
        .getContext('2d')!
        .drawImage(
            image,
            (image.width - side) / 2,
            (image.height - side) / 2,
            side,
            side,
            0,
            0,
            PHOTO_SIZE,
            PHOTO_SIZE,
        );
    image.close();
    return canvas.toDataURL('image/jpeg', 0.85);
}
