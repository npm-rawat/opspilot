import { Controller, Get } from '@nestjs/common';
import { Public } from '@opspilot/shared/api-core';
import type { HealthResponse } from '@opspilot/shared/contracts';

@Public()
@Controller('health')
export class HealthController {
    @Get()
    check(): HealthResponse {
        return {
            status: 'ok',
            uptimeSeconds: Math.floor(process.uptime()),
            timestamp: new Date().toISOString(),
        };
    }
}
