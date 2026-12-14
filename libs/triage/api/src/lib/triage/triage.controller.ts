import { Body, Controller, Delete, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { LlmRateLimit, RequestId, RequireRole, ZodPipe } from '@opspilot/shared/api-core';
import { type TicketDetail, TriageCorrection } from '@opspilot/triage/contracts';
import { z } from 'zod';
import { TriageService } from './triage.service';

@RequireRole('agent')
@Controller('tickets/:id/triage')
export class TriageController {
    constructor(private readonly triage: TriageService) {}

    @Post()
    @LlmRateLimit()
    @HttpCode(200)
    classify(
        @Param('id', new ZodPipe(z.uuid())) id: string,
        @RequestId() requestId: string,
    ): Promise<TicketDetail> {
        return this.triage.classify(id, requestId);
    }

    @Post('approve')
    @HttpCode(200)
    approve(@Param('id', new ZodPipe(z.uuid())) id: string): Promise<TicketDetail> {
        return this.triage.approve(id);
    }

    @Delete()
    reset(@Param('id', new ZodPipe(z.uuid())) id: string): Promise<TicketDetail> {
        return this.triage.reset(id);
    }

    @Patch()
    correct(
        @Param('id', new ZodPipe(z.uuid())) id: string,
        @Body(new ZodPipe(TriageCorrection)) correction: TriageCorrection,
    ): Promise<TicketDetail> {
        return this.triage.correct(id, correction);
    }
}
