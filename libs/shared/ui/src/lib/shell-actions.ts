import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';

export type ShellAction = 'search' | 'tour';
export type TicketView = 'list' | 'board';

/** Lets the header's buttons reach the page that knows how to answer them. */
@Injectable({ providedIn: 'root' })
export class ShellActions {
    private readonly requests = new Subject<ShellAction>();

    readonly requested = this.requests.asObservable();
    /** True while a page is listening, so the header shows the buttons. */
    readonly available = signal(false);
    /** The tickets view on screen, so the tab bar can mark it. */
    readonly shownView = signal<TicketView>('list');
    /** A view picked in the tab bar, until the tickets page has taken it. */
    readonly askedView = signal<TicketView | null>(null);

    request(action: ShellAction): void {
        this.requests.next(action);
    }
}
