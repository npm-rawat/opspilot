import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';

export type ShellAction = 'search' | 'tour';

/** Lets the header's buttons reach the page that knows how to answer them. */
@Injectable({ providedIn: 'root' })
export class ShellActions {
    private readonly requests = new Subject<ShellAction>();

    readonly requested = this.requests.asObservable();
    /** True while a page is listening, so the header shows the buttons. */
    readonly available = signal(false);

    request(action: ShellAction): void {
        this.requests.next(action);
    }
}
