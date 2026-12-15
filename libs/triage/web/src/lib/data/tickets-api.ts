import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { LlmAllowance } from '@opspilot/shared/contracts';
import { API_URL, SseClient } from '@opspilot/shared/ui';
import type {
    Attachment,
    RefineResponse,
    ReplyRequest,
    DraftEvent,
    StatsQuery,
    ReviewRequest,
    TicketDetail,
    TicketIds,
    TicketListQuery,
    TicketListResponse,
    TriageCorrection,
    TriageOverview,
    TriageStats,
} from '@opspilot/triage/contracts';
import { type Observable, Subject, tap } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class TicketsApi {
    private readonly http = inject(HttpClient);
    private readonly sse = inject(SseClient);
    private readonly base = inject(API_URL);
    private readonly url = `${this.base}/tickets`;
    private readonly changes = new Subject<void>();

    /** Emits after any write, so open lists can reload. */
    readonly changed = this.changes.asObservable();

    list(query: TicketListQuery): Observable<TicketListResponse> {
        let params = new HttpParams();
        for (const [key, value] of Object.entries(query)) {
            if (value !== undefined && value !== '') params = params.set(key, value);
        }
        return this.http.get<TicketListResponse>(this.url, { params });
    }

    detail(id: string): Observable<TicketDetail> {
        return this.http.get<TicketDetail>(`${this.url}/${id}`);
    }

    overview(): Observable<TriageOverview> {
        return this.http.get<TriageOverview>(`${this.base}/triage/overview`);
    }

    stats(query: StatsQuery): Observable<TriageStats> {
        return this.http.get<TriageStats>(`${this.base}/stats/triage`, {
            params: new HttpParams({ fromObject: query }),
        });
    }

    /** How many AI calls this network has left. Asking does not use one. */
    allowance(): Observable<LlmAllowance> {
        return this.http.get<LlmAllowance>(`${this.base}/llm/allowance`);
    }

    classify(id: string): Observable<TicketDetail> {
        return this.write(this.http.post<TicketDetail>(`${this.url}/${id}/triage`, {}));
    }

    correct(id: string, correction: TriageCorrection): Observable<TicketDetail> {
        return this.write(
            this.http.patch<TicketDetail>(`${this.url}/${id}/triage`, correction),
        );
    }

    approve(id: string): Observable<TicketDetail> {
        return this.write(
            this.http.post<TicketDetail>(`${this.url}/${id}/triage/approve`, {}),
        );
    }

    /** Removes the labels and approval, so the ticket is new again. */
    reset(id: string): Observable<TicketDetail> {
        return this.write(this.http.delete<TicketDetail>(`${this.url}/${id}/triage`));
    }

    /** Takes a resolved ticket back to open. Admins only. */
    reopen(id: string): Observable<TicketDetail> {
        return this.write(this.http.post<TicketDetail>(`${this.url}/${id}/reopen`, {}));
    }

    /** Writes a new reply draft, piece by piece. Unsubscribing stops it. */
    draft(id: string): Observable<DraftEvent> {
        return this.sse.post<DraftEvent>(`${this.url}/${id}/drafts/stream`);
    }

    review(draftId: string, review: ReviewRequest): Observable<TicketDetail> {
        return this.write(
            this.http.post<TicketDetail>(`${this.base}/drafts/${draftId}/review`, review),
        );
    }

    /** The same pieces of text with spelling and grammar fixed. */
    refine(id: string, texts: string[]): Observable<RefineResponse> {
        return this.http.post<RefineResponse>(`${this.url}/${id}/refine`, { texts });
    }

    /** Sends a reply written without a draft. */
    reply(id: string, reply: ReplyRequest): Observable<TicketDetail> {
        return this.http.post<TicketDetail>(`${this.url}/${id}/replies`, reply);
    }

    /** Uploads an image or video for a reply on this ticket. */
    attach(id: string, file: File): Observable<Attachment> {
        const form = new FormData();
        form.append('file', file);
        return this.http.post<Attachment>(`${this.url}/${id}/attachments`, form);
    }

    file(attachmentId: string): Observable<Blob> {
        return this.http.get(`${this.base}/attachments/${attachmentId}`, {
            responseType: 'blob',
        });
    }

    engage(minConfidence: number): Observable<TicketIds> {
        return this.write(
            this.http.post<TicketIds>(`${this.base}/triage/autopilot`, { minConfidence }),
        );
    }

    undoApprovals(ticketIds: string[]): Observable<TicketIds> {
        return this.write(
            this.http.post<TicketIds>(`${this.base}/triage/autopilot/undo`, {
                ticketIds,
            }),
        );
    }

    private write<T>(request: Observable<T>): Observable<T> {
        return request.pipe(tap(() => this.changes.next()));
    }
}
