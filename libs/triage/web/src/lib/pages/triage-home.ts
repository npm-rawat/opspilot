import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
    selector: 'ops-triage-home',
    template: `
        <h1>Support Ticket Triage</h1>
        <p>This module is scaffolded. Its screens are not built yet.</p>
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TriageHome {}
