import { Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { RequireRole, ZodPipe } from '@opspilot/shared/api-core';
import {
    type TicketDetail,
    TicketListQuery,
    type TicketListResponse,
    ticketNumber,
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
    async detail(
        /** The ticket's ID, or its key such as `OPS-12`. */
        @Param(
            'id',
            new ZodPipe(z.union([z.uuid(), z.string().regex(/^OPS-[1-9][0-9]{0,8}$/i)])),
        )
        ref: string,
    ): Promise<TicketDetail> {
        const number = ticketNumber(ref);
        const id = number === null ? ref : await this.tickets.idOf(number);
        return this.tickets.detail(id);
    }

    @Post(':id/reopen')
    @RequireRole('admin')
    @HttpCode(200)
    reopen(@Param('id', new ZodPipe(z.uuid())) id: string): Promise<TicketDetail> {
        return this.tickets.reopen(id);
    }
}
