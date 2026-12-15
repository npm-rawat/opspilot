import type { ServerResponse } from 'node:http';
import { Body, Controller, HttpCode, Param, Post, Res } from '@nestjs/common';
import {
    CurrentUser,
    LlmRateLimit,
    RequestId,
    RequireRole,
    ZodPipe,
} from '@opspilot/shared/api-core';
import type { User } from '@opspilot/shared/contracts';
import {
    RefineRequest,
    type RefineResponse,
    ReplyRequest,
    ReviewRequest,
    type TicketDetail,
} from '@opspilot/triage/contracts';
import { z } from 'zod';
import { DraftsService } from './drafts.service';

@RequireRole('agent')
@Controller()
export class DraftsController {
    constructor(private readonly drafts: DraftsService) {}

    /** Server-sent events, one `DraftEvent` each. Closing the request stops it. */
    @Post('tickets/:id/drafts/stream')
    @LlmRateLimit()
    async stream(
        @Param('id', new ZodPipe(z.uuid())) id: string,
        @RequestId() requestId: string,
        @Res() response: ServerResponse,
    ): Promise<void> {
        const gone = new AbortController();
        response.on('close', () => gone.abort());
        const input = await this.drafts.input(id);
        response.writeHead(200, {
            'content-type': 'text/event-stream; charset=utf-8',
            'cache-control': 'no-cache, no-transform',
            // Stops proxies holding the stream back.
            'x-accel-buffering': 'no',
        });
        response.flushHeaders();
        for await (const event of this.drafts.stream(id, input, requestId, gone.signal)) {
            if (!gone.signal.aborted)
                response.write(`data: ${JSON.stringify(event)}\n\n`);
        }
        response.end();
    }

    @Post('tickets/:id/refine')
    @LlmRateLimit()
    @HttpCode(200)
    refine(
        @Param('id', new ZodPipe(z.uuid())) id: string,
        @RequestId() requestId: string,
        @Body(new ZodPipe(RefineRequest)) { texts }: RefineRequest,
    ): Promise<RefineResponse> {
        return this.drafts.refine(id, texts, requestId);
    }

    @Post('tickets/:id/replies')
    @HttpCode(200)
    reply(
        @Param('id', new ZodPipe(z.uuid())) id: string,
        @CurrentUser() user: User,
        @Body(new ZodPipe(ReplyRequest)) reply: ReplyRequest,
    ): Promise<TicketDetail> {
        return this.drafts.reply(id, user, reply);
    }

    @Post('drafts/:id/review')
    @HttpCode(200)
    review(
        @Param('id', new ZodPipe(z.uuid())) id: string,
        @CurrentUser() user: User,
        @Body(new ZodPipe(ReviewRequest)) review: ReviewRequest,
    ): Promise<TicketDetail> {
        return this.drafts.review(id, user, review);
    }
}
