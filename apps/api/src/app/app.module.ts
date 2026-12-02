import { Module } from '@nestjs/common';
import { SharedApiCoreModule } from '@opspilot/shared/api-core';
import { TriageApiModule } from '@opspilot/triage/api';
import { HealthController } from './health/health.controller';

@Module({
    imports: [SharedApiCoreModule, TriageApiModule],
    controllers: [HealthController],
})
export class AppModule {}
