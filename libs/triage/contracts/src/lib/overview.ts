import { z } from 'zod';
import { Priority, Team } from './labels';
import { ApprovalSource } from './ticket';

/** Minutes allowed for a first reply, by priority. */
export const REPLY_MINUTES: Readonly<Record<Priority, number>> = {
    urgent: 60,
    high: 240,
    medium: 480,
    low: 2880,
};

/** An open ticket that still needs a person, placed against its reply time. */
export const RunwayTicket = z.object({
    id: z.uuid(),
    subject: z.string(),
    priority: Priority,
    createdAt: z.iso.datetime(),
});
export type RunwayTicket = z.infer<typeof RunwayTicket>;

/** Counts over every open (not resolved) ticket, unless a field says otherwise. */
export const TriageOverview = z.object({
    open: z.number().int(),
    needsYou: z.number().int(),
    resolved: z.number().int(),
    autopiloted: z.number().int(),
    /** Over every ticket, resolved ones too: what the approval filters would list. */
    approved: z.record(ApprovalSource, z.number().int()),
    /** Every ticket with an AI score, resolved too, counted per whole percent 0-100. */
    scores: z.array(z.number().int()).length(101),
    unlabelled: z.number().int(),
    /** The newest few unlabelled tickets, for labelling in one go. */
    nextUnlabelled: z.array(z.uuid()),
    byPriority: z.record(Priority, z.number().int()),
    byTeam: z.record(Team, z.number().int()),
    /** Confidence of each ticket autopilot may take, to preview a threshold. */
    candidates: z.array(z.number()),
    /** For each priority, the most recent tickets that need a person. */
    runway: z.array(RunwayTicket),
    /** For each priority, how many that need a person are past their reply time. */
    late: z.record(Priority, z.number().int()),
});
export type TriageOverview = z.infer<typeof TriageOverview>;

export const AutopilotRequest = z.strictObject({
    minConfidence: z.number().min(0.8).max(0.99),
});
export type AutopilotRequest = z.infer<typeof AutopilotRequest>;

export const ApprovalUndoRequest = z.strictObject({
    ticketIds: z.array(z.uuid()).min(1).max(1000),
});
export type ApprovalUndoRequest = z.infer<typeof ApprovalUndoRequest>;

export const TicketIds = z.object({ ticketIds: z.array(z.uuid()) });
export type TicketIds = z.infer<typeof TicketIds>;
