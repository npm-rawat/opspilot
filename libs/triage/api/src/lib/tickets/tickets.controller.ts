import { Controller, Get, Param, Query } from '@nestjs/common';
import { RequireRole, ZodPipe } from '@opspilot/shared/api-core';
import {
    type TicketDetail,
    TicketListQuery,
    type TicketListResponse,
} from '@opspilot/triage/contracts';
import { z } from 'zod';
import { TicketsService } from './tickets.service';

@RequireRole('agent')
@Controller('tickets')
export class TicketsController {
    constructor(private readonly tickets: TicketsService) {}

    @Get()
    list(
        @Query(new ZodPipe(TicketListQuery)) query: TicketListQuery,
    ): Promise<TicketListResponse> {
        return this.tickets.list(query);
    }

    @Get(':id')
    detail(@Param('id', new ZodPipe(z.uuid())) id: string): Promise<TicketDetail> {
        return this.tickets.detail(id);
    }
}
