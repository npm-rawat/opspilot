import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ApiException, ENV, type Env } from '@opspilot/shared/api-core';
import { DATABASE, type Database } from '@opspilot/shared/db';
import {
    type Attachment,
    MAX_FILES_PER_TICKET,
    MAX_IMAGE_BYTES,
    MAX_VIDEO_BYTES,
} from '@opspilot/triage/contracts';
import { and, count, eq, inArray, notInArray, sql, sum } from 'drizzle-orm';
import { ticketAttachments, ticketMessages, tickets } from '../db/schema';
import { ticketNotFound } from '../tickets/tickets.service';
import { fileType } from './file-type';

export interface Upload {
    buffer: Buffer;
    originalname: string;
    size: number;
}

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

const refused = (status: HttpStatus, code: string, message: string) =>
    new ApiException(status, code, message);

/**
 * Removes the ticket's uploads that neither `ids` nor an earlier reply shows. A
 * reply naming a file of another ticket is refused.
 */
export async function keepOnly(tx: Transaction, ticketId: string, ids: string[]) {
    if (ids.length) {
        const [{ found }] = await tx
            .select({ found: count() })
            .from(ticketAttachments)
            .where(
                and(
                    eq(ticketAttachments.ticketId, ticketId),
                    inArray(ticketAttachments.id, ids),
                ),
            );
        if (found !== new Set(ids).size) {
            throw refused(
                HttpStatus.BAD_REQUEST,
                'unknown_attachment',
                'A file in this reply is missing. Add it again.',
            );
        }
    }
    const shownEarlier = sql`exists (select 1 from ${ticketMessages}
        where ${ticketMessages.ticketId} = ${ticketId}
        and position(${ticketAttachments.id}::text in ${ticketMessages.doc}::text) > 0)`;
    await tx
        .delete(ticketAttachments)
        .where(
            and(
                eq(ticketAttachments.ticketId, ticketId),
                ids.length ? notInArray(ticketAttachments.id, ids) : undefined,
                sql`not ${shownEarlier}`,
            ),
        );
}

@Injectable()
export class AttachmentsService {
    constructor(
        @Inject(DATABASE) private readonly db: Database,
        @Inject(ENV) private readonly env: Env,
    ) {}

    async add(ticketId: string, upload: Upload): Promise<Attachment> {
        const mime = fileType(upload.buffer);
        if (!mime) {
            throw refused(
                HttpStatus.UNSUPPORTED_MEDIA_TYPE,
                'unsupported_file',
                'Only PNG, JPEG, GIF and WebP images and MP4 or WebM videos',
            );
        }
        const image = mime.startsWith('image/');
        const limit = image ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
        if (upload.size > limit) {
            throw refused(
                HttpStatus.PAYLOAD_TOO_LARGE,
                'file_too_large',
                `${image ? 'Images' : 'Videos'} can be at most ${limit / 1024 / 1024} MB`,
            );
        }
        const [ticket] = await this.db
            .select({ status: tickets.status })
            .from(tickets)
            .where(eq(tickets.id, ticketId));
        if (!ticket) throw ticketNotFound();
        if (ticket.status === 'resolved') {
            throw refused(
                HttpStatus.CONFLICT,
                'ticket_resolved',
                'This ticket is resolved and needs no new reply',
            );
        }
        await this.checkSpace(ticketId, upload.size);
        const name = upload.originalname.slice(-120) || 'file';
        const [row] = await this.db
            .insert(ticketAttachments)
            .values({ ticketId, name, mime, size: upload.size, data: upload.buffer })
            .returning({ id: ticketAttachments.id });
        return { id: row.id, name, mime, size: upload.size };
    }

    async read(id: string) {
        const [row] = await this.db
            .select()
            .from(ticketAttachments)
            .where(eq(ticketAttachments.id, id));
        if (!row) {
            throw refused(
                HttpStatus.NOT_FOUND,
                'attachment_not_found',
                'No file has this ID',
            );
        }
        return { mime: row.mime, data: Buffer.from(row.data) };
    }

    /** The demo is public, so uploads are bounded per ticket and in all. */
    private async checkSpace(ticketId: string, size: number): Promise<void> {
        const [{ files }] = await this.db
            .select({ files: count() })
            .from(ticketAttachments)
            .where(eq(ticketAttachments.ticketId, ticketId));
        if (files >= MAX_FILES_PER_TICKET) {
            throw refused(
                HttpStatus.CONFLICT,
                'no_room',
                `A ticket can hold ${MAX_FILES_PER_TICKET} files`,
            );
        }
        const [{ used }] = await this.db
            .select({ used: sum(ticketAttachments.size).mapWith(Number) })
            .from(ticketAttachments);
        if ((used ?? 0) + size > this.env.ATTACHMENTS_MAX_TOTAL_MB * 1024 * 1024) {
            throw refused(
                HttpStatus.CONFLICT,
                'no_room',
                'The demo has no more room for files',
            );
        }
    }
}
