import { Module } from '@nestjs/common';
import { SharedLlmModule } from '@opspilot/shared/llm';
import { AutopilotController } from './autopilot/autopilot.controller';
import { AutopilotService } from './autopilot/autopilot.service';
import { TicketsController } from './tickets/tickets.controller';
import { TicketsService } from './tickets/tickets.service';
import { TriageController } from './triage/triage.controller';
import { TriageService } from './triage/triage.service';

/** Needs the global `SharedDbModule` in the application. */
@Module({
    imports: [SharedLlmModule],
    controllers: [TicketsController, TriageController, AutopilotController],
    providers: [TicketsService, TriageService, AutopilotService],
})
export class TriageApiModule {}
