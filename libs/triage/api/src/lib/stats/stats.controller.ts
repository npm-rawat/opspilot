import { Controller, Get, Query } from '@nestjs/common';
import { RequireRole, ZodPipe } from '@opspilot/shared/api-core';
import { StatsQuery, type TriageStats } from '@opspilot/triage/contracts';
import { StatsService } from './stats.service';

@RequireRole('agent')
@Controller('stats')
export class StatsController {
    constructor(private readonly stats: StatsService) {}

    @Get('triage')
    triage(@Query(new ZodPipe(StatsQuery)) query: StatsQuery): Promise<TriageStats> {
        return this.stats.triage(query);
    }
}
