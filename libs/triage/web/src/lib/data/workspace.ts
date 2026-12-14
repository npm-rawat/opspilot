import { Injectable } from '@angular/core';

/** Where the agent was, so coming back from a ticket's own page finds it again. */
@Injectable({ providedIn: 'root' })
export class Workspace {
    /** The ticket whose dialog is open, or was left open for its full page. */
    ticket: string | null = null;
    /** The list or the board, and the preference it was switched from. */
    view: { shown: 'list' | 'board'; preferred: 'list' | 'board' } | null = null;
}
