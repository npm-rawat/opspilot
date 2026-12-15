import { Module } from '@nestjs/common';
import { SharedLlmModule } from '@opspilot/shared/llm';
import { AutopilotController } from './autopilot/autopilot.controller';
import { AutopilotService } from './autopilot/autopilot.service';
import { AttachmentsController } from './drafts/attachments.controller';
import { AttachmentsService } from './drafts/attachments.service';
import { DraftsController } from './drafts/drafts.controller';
import { DraftsService } from './drafts/drafts.service';
import { StatsController } from './stats/stats.controller';
import { StatsService } from './stats/stats.service';
import { TicketsController } from './tickets/tickets.controller';
import { TicketsService } from './tickets/tickets.service';
import { TriageController } from './triage/triage.controller';
import { TriageService } from './triage/triage.service';

/** Needs the global `SharedDbModule` in the application. */
@Module({
    imports: [SharedLlmModule],
    controllers: [
        TicketsController,
        TriageController,
        DraftsController,
        AutopilotController,
        AttachmentsController,
        StatsController,
    ],
    providers: [
        TicketsService,
        TriageService,
        DraftsService,
        AttachmentsService,
        AutopilotService,
        StatsService,
    ],
})
export class TriageApiModule {}
