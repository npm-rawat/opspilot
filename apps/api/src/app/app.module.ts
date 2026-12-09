import { Module } from '@nestjs/common';
import { SharedApiCoreModule } from '@opspilot/shared/api-core';
import { SharedDbModule } from '@opspilot/shared/db';
import { TriageApiModule } from '@opspilot/triage/api';
import { HealthController } from './health/health.controller';

@Module({
    imports: [SharedApiCoreModule, SharedDbModule, TriageApiModule],
    controllers: [HealthController],
})
export class AppModule {}
