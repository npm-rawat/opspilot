import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import type { LlmQuota } from '@opspilot/shared/contracts';
import { API_URL } from '@opspilot/shared/ui';

const TASKS: Readonly<Record<string, string>> = {
    classify: 'Triage',
    draft: 'Reply drafts',
};

const share = (used: number, limit: number | null) =>
    limit ? Math.min(100, (used / limit) * 100) : 0;

/** What is left of today's free AI calls, model by model. */
@Component({
    selector: 'ops-ai-quota',
    imports: [DatePipe, DecimalPipe],
    templateUrl: './ai-quota.html',
    styleUrl: './ai-quota.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AiQuota {
    private readonly http = inject(HttpClient);
    private readonly url = `${inject(API_URL)}/llm/quota`;

    protected readonly quota = rxResource({
        stream: () => this.http.get<LlmQuota>(this.url),
    });
    protected readonly share = share;

    protected use({ task, fallback }: { task: string; fallback: boolean }): string {
        return `${TASKS[task] ?? task}${fallback ? ' (backup)' : ''}`;
    }
}
