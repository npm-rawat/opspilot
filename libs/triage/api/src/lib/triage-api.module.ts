import { Module } from '@nestjs/common';
import { TicketsController } from './tickets/tickets.controller';
import { TicketsService } from './tickets/tickets.service';

/** Needs the global `SharedDbModule` in the application. */
@Module({
    controllers: [TicketsController],
    providers: [TicketsService],
})
export class TriageApiModule {}
