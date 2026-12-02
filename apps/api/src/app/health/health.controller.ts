import { Controller, Get } from '@nestjs/common';
import type { HealthResponse } from '@opspilot/shared/contracts';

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
