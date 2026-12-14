import { inject, Injectable } from '@angular/core';
import { ATTACHMENT_PREFIX } from '@opspilot/triage/contracts';
import { firstValueFrom } from 'rxjs';
import { TicketsApi } from './tickets-api';

/**
 * Turns `attachment:<id>` into something an `<img>` can show. The file needs the
 * token, so it is fetched and handed over as a `blob:` address.
 */
@Injectable({ providedIn: 'root' })
export class AttachmentUrls {
    private readonly api = inject(TicketsApi);
    private readonly urls = new Map<string, Promise<string>>();

    resolve(src: string): Promise<string> {
        const id = src.slice(ATTACHMENT_PREFIX.length);
        let url = this.urls.get(id);
        if (!url) {
            url = firstValueFrom(this.api.file(id)).then((blob) =>
                URL.createObjectURL(blob),
            );
            url.catch(() => this.urls.delete(id));
            this.urls.set(id, url);
        }
        return url;
    }

    /** A file just uploaded needs no fetching. */
    remember(id: string, file: Blob): void {
        this.urls.set(id, Promise.resolve(URL.createObjectURL(file)));
    }
}
