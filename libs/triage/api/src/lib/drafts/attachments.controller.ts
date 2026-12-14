import {
    Controller,
    Get,
    Header,
    HttpStatus,
    Param,
    Post,
    StreamableFile,
    UploadedFile,
    UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiException, RequireRole, ZodPipe } from '@opspilot/shared/api-core';
import { type Attachment, MAX_VIDEO_BYTES } from '@opspilot/triage/contracts';
import { z } from 'zod';
import { AttachmentsService, type Upload } from './attachments.service';

@RequireRole('agent')
@Controller()
export class AttachmentsController {
    constructor(private readonly attachments: AttachmentsService) {}

    /** One file, in the `file` field of a multipart form. */
    @Post('tickets/:id/attachments')
    @UseInterceptors(
        FileInterceptor('file', { limits: { fileSize: MAX_VIDEO_BYTES, files: 1 } }),
    )
    add(
        @Param('id', new ZodPipe(z.uuid())) id: string,
        @UploadedFile() file: Upload | undefined,
    ): Promise<Attachment> {
        if (!file) {
            throw new ApiException(
                HttpStatus.BAD_REQUEST,
                'validation_failed',
                'Send one file',
            );
        }
        return this.attachments.add(id, file);
    }

    @Get('attachments/:id')
    @Header('x-content-type-options', 'nosniff')
    @Header('cache-control', 'private, max-age=86400')
    async read(@Param('id', new ZodPipe(z.uuid())) id: string): Promise<StreamableFile> {
        const { mime, data } = await this.attachments.read(id);
        return new StreamableFile(data, { type: mime, length: data.length });
    }
}
