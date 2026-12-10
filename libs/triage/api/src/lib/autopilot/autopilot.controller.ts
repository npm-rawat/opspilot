import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { RequireRole, ZodPipe } from '@opspilot/shared/api-core';
import {
    ApprovalUndoRequest,
    AutopilotRequest,
    type TicketIds,
    type TriageOverview,
} from '@opspilot/triage/contracts';
import { AutopilotService } from './autopilot.service';

@RequireRole('agent')
@Controller('triage')
export class AutopilotController {
    constructor(private readonly autopilot: AutopilotService) {}

    @Get('overview')
    overview(): Promise<TriageOverview> {
        return this.autopilot.overview();
    }

    @Post('autopilot')
    @HttpCode(200)
    engage(
        @Body(new ZodPipe(AutopilotRequest)) { minConfidence }: AutopilotRequest,
    ): Promise<TicketIds> {
        return this.autopilot.engage(minConfidence);
    }

    @Post('autopilot/undo')
    @HttpCode(200)
    undo(
        @Body(new ZodPipe(ApprovalUndoRequest)) { ticketIds }: ApprovalUndoRequest,
    ): Promise<TicketIds> {
        return this.autopilot.undo(ticketIds);
    }
}
