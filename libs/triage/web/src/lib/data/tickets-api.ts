import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { API_URL } from '@opspilot/shared/ui';
import type {
    TicketDetail,
    TicketListQuery,
    TicketListResponse,
    TriageCorrection,
} from '@opspilot/triage/contracts';
import type { Observable } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class TicketsApi {
    private readonly http = inject(HttpClient);
    private readonly url = `${inject(API_URL)}/tickets`;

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

    classify(id: string): Observable<TicketDetail> {
        return this.http.post<TicketDetail>(`${this.url}/${id}/triage`, {});
    }

    correct(id: string, correction: TriageCorrection): Observable<TicketDetail> {
        return this.http.patch<TicketDetail>(`${this.url}/${id}/triage`, correction);
    }
}
