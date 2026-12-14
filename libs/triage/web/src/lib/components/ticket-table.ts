import { ticketKey } from '@opspilot/triage/contracts';
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
    output,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { Icon } from '@opspilot/shared/ui';
import { Dropdown } from '@opspilot/shared/ui/dropdown';
import type { TicketListItem } from '@opspilot/triage/contracts';
import { LABEL_FIELDS, labelText, CATEGORY_LOOKS } from '../data/labels';
import { age } from '../data/time';
import { ConfidenceRing } from './confidence-ring';
import { pickedState, SelectBox } from './select-box';

export interface LabelEdit {
    ticket: TicketListItem;
    key: 'priority' | 'team';
    value: string;
}

const optionsOf = (key: string) =>
    LABEL_FIELDS.find((field) => field.key === key)?.options ?? [];

/** The ticket rows. Priority and team can be changed without opening a ticket. */
@Component({
    selector: 'ops-ticket-table',
    imports: [MatIconModule, RouterLink, Icon, ConfidenceRing, Dropdown, SelectBox],
    templateUrl: './ticket-table.html',
    styleUrl: './ticket-table.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TicketTable {
    protected readonly categories = CATEGORY_LOOKS;
    readonly tickets = input.required<TicketListItem[]>();
    /** AI Lens: shows the telling words of each triaged ticket. */
    readonly lens = input(false);
    /** True while rows are being taken away, so they animate out. */
    readonly shrinking = input(false);
    readonly selected = input.required<ReadonlySet<string>>();
    /** The most tickets that can be selected at once. */
    readonly limit = input(Infinity);
    /** Just labelled by the AI. */
    readonly triaged = input<ReadonlySet<string>>(new Set());
    readonly toggled = output<string>();
    /** True to select every row, false to select none. */
    readonly toggledAll = output<boolean>();
    readonly edit = output<LabelEdit>();

    /** The state of the "select all" box. */
    protected readonly all = computed(() =>
        pickedState(this.tickets(), this.selected(), this.limit()),
    );

    protected readonly priorities = optionsOf('priority');
    protected readonly teams = optionsOf('team');
    protected readonly labelText = labelText;
    protected readonly age = age;
    protected readonly ticketKey = ticketKey;
}
