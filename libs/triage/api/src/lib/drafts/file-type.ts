import type { Attachment } from '@opspilot/triage/contracts';

/** The type by the file's first bytes; what the browser claims is not trusted. */
export function fileType(data: Buffer): Attachment['mime'] | null {
    const starts = (hex: string, at = 0) =>
        data.subarray(at, at + hex.length / 2).toString('hex') === hex;
    if (starts('89504e470d0a1a0a')) return 'image/png';
    if (starts('ffd8ff')) return 'image/jpeg';
    if (starts('47494638')) return 'image/gif';
    if (starts('52494646') && starts('57454250', 8)) return 'image/webp';
    // `ftyp`: MP4 and its relatives. `1a45dfa3`: WebM.
    if (starts('66747970', 4)) return 'video/mp4';
    if (starts('1a45dfa3')) return 'video/webm';
    return null;
}
