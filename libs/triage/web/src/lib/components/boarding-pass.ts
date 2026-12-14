import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
    linkedSignal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from '@opspilot/shared/ui';
import { TEAM_NAMES, type TicketDetail, ticketKey } from '@opspilot/triage/contracts';
import { labelText } from '../data/labels';
import { age, duration } from '../data/time';
import { ConfidenceRing } from './confidence-ring';

/** How far along the flight a ticket is, in percent. */
const PROGRESS: Readonly<Record<TicketDetail['status'], number>> = {
    new: 0,
    needs_manual: 0,
    triaged: 50,
    resolved: 100,
};

/**
 * The top of a ticket, drawn as a boarding pass: who it is from, which team it is
 * going to and how far it has got.
 */
@Component({
    selector: 'ops-boarding-pass',
    imports: [RouterLink, Icon, ConfidenceRing],
    templateUrl: './boarding-pass.html',
    styleUrl: './boarding-pass.scss',
    host: {
        '[class]': "'p-' + (ticket().triage?.priority ?? 'none')",
        '[class.full]': 'full()',
    },
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoardingPass {
    readonly ticket = input.required<TicketDetail>();
    /** True on the ticket's own page, where the key is not a link. */
    readonly full = input(false);

    protected readonly key = computed(() => ticketKey(this.ticket().number));
    protected readonly copied = linkedSignal({
        source: this.key,
        computation: () => false,
    });
    protected readonly team = computed(() => {
        const team = this.ticket().triage?.team;
        return team ? TEAM_NAMES[team] : 'Not routed';
    });
    protected readonly progress = computed(() => PROGRESS[this.ticket().status]);
    /** Time waited: still running, or how long the answer took. */
    protected readonly waited = computed(() => {
        const { createdAt, resolvedAt } = this.ticket();
        if (!resolvedAt) return age(createdAt);
        return duration((Date.parse(resolvedAt) - Date.parse(createdAt)) / 60_000);
    });
    protected readonly labelText = labelText;

    protected copyLink(): void {
        const url = new URL(`triage/browse/${this.key()}`, document.baseURI).href;
        void navigator.clipboard?.writeText(url).then(() => this.copied.set(true));
    }
}
