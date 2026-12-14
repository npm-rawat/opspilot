import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { API_URL } from '@opspilot/shared/ui';
import type {
    TicketDetail,
    TicketIds,
    TicketListQuery,
    TicketListResponse,
    TriageCorrection,
    TriageOverview,
} from '@opspilot/triage/contracts';
import { type Observable, Subject, tap } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class TicketsApi {
    private readonly http = inject(HttpClient);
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
