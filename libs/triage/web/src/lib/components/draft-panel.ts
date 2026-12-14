import { NgTemplateOutlet } from '@angular/common';
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    inject,
    input,
    linkedSignal,
    output,
    signal,
    viewChild,
} from '@angular/core';
import { errorMessage, Icon } from '@opspilot/shared/ui';
import {
    type Draft,
    type DraftEvent,
    docText,
    textDoc,
    MAX_REPLY_CHARS,
    type ReviewRequest,
    type TicketDetail,
} from '@opspilot/triage/contracts';
import type { Observable, Subscription } from 'rxjs';
import { TicketsApi } from '../data/tickets-api';
import { type Edit, RichEditor } from './rich-editor';
import { textParts } from './rich-text/text-parts';

/** The pace of the typing effect, as in the AI summary. */
const TICK_MS = 18;
const LETTERS_PER_TICK = 2;

/** Typing is decoration, so it runs only under full animation. */
const typed = () => document.documentElement.dataset['motion'] === 'full';

const CUT_OFF = 'The reply was cut off. Try again, or finish it by hand.';

const PROBLEMS: Readonly<Record<string, string>> = {
    llm_not_configured: 'No AI provider is configured, so replies cannot be drafted.',
    llm_daily_cap: 'The daily AI limit is used up. Try again tomorrow.',
    llm_unavailable: 'The AI could not write a reply just now. Try again shortly.',
    draft_interrupted: CUT_OFF,
};

/** The reply box: written by the agent, or drafted and proofread by the AI. */
@Component({
    selector: 'ops-draft-panel',
    imports: [Icon, NgTemplateOutlet, RichEditor],
    templateUrl: './draft-panel.html',
    styleUrl: './draft-panel.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DraftPanel {
    private readonly api = inject(TicketsApi);
    private stream: Subscription | null = null;
    private confirmTimer: ReturnType<typeof setTimeout> | undefined;
    private typer: ReturnType<typeof setInterval> | undefined;
    /** Set once the stream has ended and only the typing is left. */
    private typed: (() => void) | null = null;
    /** Ends the stream that is running as an incomplete draft. */
    private halt: () => void = () => undefined;

    readonly ticket = input.required<TicketDetail>();
    /** The ticket with its newest draft, or as the server returned it. */
    readonly changed = output<TicketDetail>();
    /** What is shown no longer matches the server. */
    readonly stale = output<void>();

    protected readonly maxReply = MAX_REPLY_CHARS;
    private readonly editor = viewChild.required(RichEditor);

    protected readonly streaming = signal(false);
    /** The AI is proofreading rather than writing. */
    protected readonly refining = signal(false);
    /** The text arriving now. */
    private readonly live = signal('');
    /** How many of its letters have been typed out. */
    private readonly shown = signal(0);
    protected readonly typing = computed(() =>
        typed() ? this.live().slice(0, this.shown()) : this.live(),
    );
    protected readonly model = signal('');
    protected readonly saving = signal(false);
    protected readonly uploading = signal(false);
    protected readonly error = signal('');
    /** True after a first tap on Regenerate that would lose an edit. */
    protected readonly confirming = signal(false);

    protected readonly draft = computed(() => this.ticket().latestDraft);
    /** A draft still waiting to be sent or rejected. */
    protected readonly pending = computed(() => {
        const draft = this.draft();
        return draft?.status === 'ready' || draft?.status === 'failed' ? draft : null;
    });
    private readonly source = computed(() => this.pending()?.body ?? '');
    /** What the editor starts from. */
    protected readonly initial = computed(() => textDoc(this.source()));
    /** The reply as the agent has it now. */
    protected readonly reply = linkedSignal<string, Edit>({
        source: this.source,
        computation: (body) => ({ doc: textDoc(body), text: body, dirty: false }),
    });
    protected readonly edited = computed(() => this.reply().dirty);
    protected readonly tooLong = computed(
        () => this.reply().text.length > MAX_REPLY_CHARS,
    );
    constructor() {
        inject(DestroyRef).onDestroy(() => {
            this.stream?.unsubscribe();
            clearTimeout(this.confirmTimer);
            clearInterval(this.typer);
        });
    }

    protected generate(): void {
        // A new draft replaces whatever the agent typed.
        if (this.edited() && this.reply().text.trim() && !this.confirming()) {
            this.confirming.set(true);
            this.confirmTimer = setTimeout(() => this.confirming.set(false), 4000);
            return;
        }
        this.confirming.set(false);
        this.refining.set(false);
        this.streaming.set(true);
        this.live.set('');
        this.shown.set(0);
        this.typed = null;
        this.model.set('');
        this.error.set('');

        let id = '';
        let finished = false;
        const end = (status: Draft['status'], problem = '') => {
            finished = true;
            const settle = () => {
                this.typed = null;
                clearInterval(this.typer);
                this.finish(id, status);
                this.error.set(problem);
            };
            // A finished reply is typed to its end before the editor takes over.
            if (status === 'ready' && typed()) this.typed = settle;
            else settle();
        };
        clearInterval(this.typer);
        this.typer = setInterval(() => this.type(), TICK_MS);
        this.stream = this.api.draft(this.ticket().id).subscribe({
            next: (event: DraftEvent) => {
                if (event.type === 'start') {
                    id = event.draftId;
                    this.model.set(event.model.split('/').at(-1) ?? event.model);
                } else if (event.type === 'token') {
                    this.live.update((text) => text + event.text);
                } else if (event.type === 'done') {
                    end('ready');
                } else {
                    end('failed', PROBLEMS[event.code] ?? 'Something went wrong.');
                }
            },
            error: (error: unknown) => {
                end('failed', id ? CUT_OFF : errorMessage(error));
                this.stale.emit();
            },
            complete: () => {
                if (!finished) end('failed', CUT_OFF);
            },
        });
        this.halt = () => end('failed');
    }

    protected stop(): void {
        this.stream?.unsubscribe();
        // Already complete: only the typing is skipped.
        if (this.typed) this.typed();
        else this.halt();
    }

    /** Fixes spelling and grammar, and types the corrected reply out. */
    protected refine(): void {
        const { doc, text } = this.reply();
        const parts = textParts(doc);
        if (!parts.texts.length) return;
        const stop = () => {
            this.typed = null;
            clearInterval(this.typer);
            this.streaming.set(false);
        };
        this.confirming.set(false);
        this.refining.set(true);
        this.streaming.set(true);
        this.error.set('');
        this.typed = null;
        // The old text stands while the model reads it.
        this.live.set(text);
        this.shown.set(text.length);
        this.halt = stop;
        this.stream = this.api.refine(this.ticket().id, parts.texts).subscribe({
            next: ({ texts }) => {
                const fixed = parts.apply(texts);
                const settle = () => {
                    stop();
                    this.editor().replace(fixed);
                };
                if (!typed()) return settle();
                this.live.set(docText(fixed));
                this.shown.set(0);
                this.typed = settle;
                clearInterval(this.typer);
                this.typer = setInterval(() => this.type(), TICK_MS);
            },
            error: (error: unknown) => {
                stop();
                this.error.set(errorMessage(error));
            },
        });
    }

    private type(): void {
        const length = this.live().length;
        this.shown.update((n) =>
            typed() ? Math.min(length, n + LETTERS_PER_TICK) : length,
        );
        if (this.typed && this.shown() >= length) this.typed();
    }

    protected send(): void {
        const { doc, text, dirty } = this.reply();
        const draft = this.pending();
        const finalBody = text.trim();
        const formatted = dirty ? doc : undefined;
        if (!draft) {
            this.save(
                this.api.reply(this.ticket().id, { body: finalBody, doc: formatted }),
            );
        } else if (dirty || draft.status === 'failed') {
            this.review({ action: 'edit', finalBody, finalDoc: formatted });
        } else {
            this.review({ action: 'approve' });
        }
    }

    private review(review: ReviewRequest): void {
        const draft = this.pending();
        if (draft) this.save(this.api.review(draft.id, review));
    }

    private save(request: Observable<TicketDetail>): void {
        this.saving.set(true);
        this.error.set('');
        request.subscribe({
            next: (ticket) => {
                this.saving.set(false);
                this.changed.emit(ticket);
            },
            error: (error: unknown) => {
                this.saving.set(false);
                this.error.set(errorMessage(error));
                this.stale.emit();
            },
        });
    }

    /** Keeps what arrived. Without an ID nothing did, and the old draft stays. */
    private finish(id: string, status: Draft['status']): void {
        this.streaming.set(false);
        if (!id) return;
        this.changed.emit({
            ...this.ticket(),
            latestDraft: {
                id,
                body: this.live(),
                status,
                createdAt: new Date().toISOString(),
            },
        });
    }
}
