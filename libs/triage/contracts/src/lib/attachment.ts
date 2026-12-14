import { z } from 'zod';

export const IMAGE_TYPES = [
    'image/png',
    'image/jpeg',
    'image/gif',
    'image/webp',
] as const;
export const VIDEO_TYPES = ['video/mp4', 'video/webm'] as const;
/** Kept small: files live in the free database. */
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 8 * 1024 * 1024;
export const MAX_FILES_PER_TICKET = 10;

export const Attachment = z.object({
    id: z.uuid(),
    name: z.string(),
    mime: z.enum([...IMAGE_TYPES, ...VIDEO_TYPES]),
    size: z.number(),
});
export type Attachment = z.infer<typeof Attachment>;
