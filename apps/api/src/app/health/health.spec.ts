import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { HealthResponse } from '@opspilot/shared/contracts';
import request from 'supertest';
import { AppModule } from '../app.module';
import { configureApp } from '../configure-app';

describe('GET /api/v1/health', () => {
    let app: INestApplication;

    beforeAll(async () => {
        process.env['LOG_LEVEL'] = 'silent';
        const moduleRef = await Test.createTestingModule({
            imports: [AppModule],
        }).compile();
        app = moduleRef.createNestApplication();
        configureApp(app);
        await app.init();
    });

    afterAll(async () => {
        await app.close();
    });

    it('returns a payload matching the shared contract', async () => {
        const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
        expect(HealthResponse.safeParse(res.body).success).toBe(true);
        expect(res.headers['x-request-id']).toBeTruthy();
    });

    it('reuses a well-formed incoming request ID', async () => {
        const res = await request(app.getHttpServer())
            .get('/api/v1/health')
            .set('x-request-id', 'abc-123');
        expect(res.headers['x-request-id']).toBe('abc-123');
    });

    it('replaces a malformed incoming request ID', async () => {
        const res = await request(app.getHttpServer())
            .get('/api/v1/health')
            .set('x-request-id', 'not valid!');
        expect(res.headers['x-request-id']).not.toBe('not valid!');
    });
});
