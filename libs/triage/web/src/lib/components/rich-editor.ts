import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    effect,
    ElementRef,
    inject,
    input,
    output,
    signal,
    viewChild,
    ViewEncapsulation,
} from '@angular/core';
import { errorMessage } from '@opspilot/shared/ui';
import {
    type Attachment,
    ATTACHMENT_PREFIX,
    docText,
    IMAGE_TYPES,
    MAX_IMAGE_BYTES,
    MAX_VIDEO_BYTES,
    type RichNode,
    VIDEO_TYPES,
} from '@opspilot/triage/contracts';
import { Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import { firstValueFrom } from 'rxjs';
import { AttachmentUrls } from '../data/attachment-urls';
import { fitImage } from './rich-text/fit-image';
import { TicketsApi } from '../data/tickets-api';
import { type Block, BLOCKS } from './rich-text/blocks';
import { editorExtensions } from './rich-text/extensions';
import { slashMenu } from './rich-text/slash-menu';

export interface Edit {
    doc: RichNode;
    text: string;
    /** Differs from the content the editor was given. */
    dirty: boolean;
}

type Menu = 'style' | 'more' | 'colour' | 'insert' | 'link' | null;

const ICONS = {
    bulletList: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
    orderedList: 'M10 6h10M10 12h10M10 18h10M4 5h1.5v4M4 15h2.5L4 19h2.5',
    taskList: 'M11 7h9M11 17h9M3.5 7l1.5 1.5L8 5.5M3.5 17l1.5 1.5 3-3',
    indent: 'M3 5h18M11 10h10M11 14h10M3 19h18M3 9l3.5 3L3 15',
    outdent: 'M3 5h18M11 10h10M11 14h10M3 19h18M6.5 9 3 12l3.5 3',
    link: 'M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.700-5.700l-1.500 1.500M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 5.700 5.700l1.500-1.500',
    media: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01',
    table: 'M4 5h16v14H4zM4 10h16M4 15h16M10 5v14',
    plus: 'M12 5v14M5 12h14',
    undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
    redo: 'm15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
    expand: 'M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5',
} as const;

const COLOURS = [
    { name: 'Default', value: '' },
    { name: 'Grey', value: '#8e8e93' },
    { name: 'Blue', value: '#3e7bfa' },
    { name: 'Teal', value: '#0f9d9d' },
    { name: 'Green', value: '#1f9d4d' },
    { name: 'Orange', value: '#d97706' },
    { name: 'Red', value: '#e5484d' },
    { name: 'Purple', value: '#8f5bff' },
];

const EMOJI = '😀 🙂 😉 😊 🙏 👍 👋 🎉 ✅ ❌ ⚠️ 🔥 💡 📌 📎 🔒 🐞 🚀 ⏳ ❤️'.split(' ');

const noop = () => undefined;

/** Moves and resizes the box between two places on screen. */
function morph(box: HTMLElement, from: DOMRect, to: DOMRect): Animation | undefined {
    const motion = document.documentElement.dataset['motion'];
    if (!motion || motion === 'off') return undefined;
    const place = ({ top, left, width, height }: DOMRect) => ({
        position: 'fixed',
        top: `${top}px`,
        left: `${left}px`,
        right: 'auto',
        bottom: 'auto',
        width: `${width}px`,
        height: `${height}px`,
        margin: '0',
    });
    return box.animate?.([place(from), place(to)], {
        duration: 300,
        easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
        // Holds the last place until the box is back in the page.
        fill: 'forwards',
    });
}

/**
 * A Jira-like editor over TipTap. It reads and writes JSON documents, never HTML,
 * and with `editable` off it shows one.
 */
@Component({
    selector: 'ops-rich-editor',
    templateUrl: './rich-editor.html',
    styleUrls: ['./rich-editor.scss', './rich-content.scss'],
    // ProseMirror builds its own DOM, so the styles cannot be scoped by Angular.
    encapsulation: ViewEncapsulation.None,
    host: {
        '[class.editable]': 'editable()',
        // A click on the dimmed page around the dialog.
        '(click)': 'backdrop($event)',
        '(keydown.escape)': 'escape($event)',
    },
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RichEditor {
    private readonly api = inject(TicketsApi);
    private readonly files = inject(AttachmentUrls);
    private readonly surface = viewChild.required<ElementRef<HTMLElement>>('surface');
    private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('chooser');
    private readonly frame = viewChild.required<ElementRef<HTMLElement>>('frame');
    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

    readonly content = input.required<RichNode>();
    readonly editable = input(true);
    /** Needed to upload files. */
    readonly ticketId = input('');
    readonly label = input('Reply');
    readonly edited = output<Edit>();
    readonly uploading = output<boolean>();

    protected readonly icons = ICONS;
    protected readonly colours = COLOURS;
    protected readonly emoji = EMOJI;
    protected readonly blocks = BLOCKS;
    protected readonly menu = signal<Menu>(null);
    protected readonly expanded = signal(false);
    private closing = false;
    protected readonly problem = signal('');
    protected readonly pending = signal(0);
    /** Bumped on every change, so the toolbar repaints. */
    private readonly version = signal(0);

    editor: Editor | null = null;
    private loaded = '';
    private baseline = '';

    constructor() {
        afterNextRender(() => this.create());
        effect(() => {
            const content = this.content();
            if (this.editor) this.load(content);
        });
        effect(() => this.editor?.setEditable(this.editable(), false));
        inject(DestroyRef).onDestroy(() => this.editor?.destroy());
    }

    /** Puts new content in as an edit of the agent's: it can be undone. */
    replace(doc: RichNode): void {
        this.editor?.commands.setContent(doc, { emitUpdate: true });
    }

    private create(): void {
        this.editor = new Editor({
            element: this.surface().nativeElement,
            editable: this.editable(),
            extensions: [
                ...editorExtensions((src) => this.files.resolve(src)),
                slashMenu(() => this.pickFile()),
            ],
            editorProps: {
                attributes: {
                    'aria-label': this.label(),
                    role: 'textbox',
                    'aria-multiline': 'true',
                },
                handlePaste: (_, event) => this.take(event.clipboardData?.files),
                handleDrop: (_, event) => this.take(event.dataTransfer?.files),
                handleKeyDown: (view, event) => {
                    this.typeAfterFile(event);
                    if (event.key !== 'Escape') return false;
                    // Leaves the editor, not the ticket.
                    this.menu.set(null);
                    void this.collapse();
                    view.dom.blur();
                    return true;
                },
            },
            onTransaction: () => this.version.update((v) => v + 1),
            onUpdate: ({ editor }) => {
                const doc = editor.getJSON() as RichNode;
                this.edited.emit({
                    doc,
                    text: docText(doc),
                    dirty: JSON.stringify(doc) !== this.baseline,
                });
            },
        });
        this.load(this.content());
    }

    private load(content: RichNode): void {
        const key = JSON.stringify(content);
        if (key === this.loaded || !this.editor) return;
        this.loaded = key;
        this.editor.commands.setContent(content, { emitUpdate: false });
        this.baseline = JSON.stringify(this.editor.getJSON());
    }

    protected toggleFull(): void {
        if (this.expanded()) {
            void this.collapse();
            return;
        }
        const frame = this.frame().nativeElement;
        const from = frame.getBoundingClientRect();
        this.setFull(true);
        void morph(frame, from, frame.getBoundingClientRect())?.finished.catch(noop);
    }

    protected async collapse(): Promise<void> {
        if (!this.expanded() || this.closing) return;
        this.closing = true;
        this.host.classList.add('closing');
        const frame = this.frame().nativeElement;
        const shrink = morph(
            frame,
            frame.getBoundingClientRect(),
            this.host.getBoundingClientRect(),
        );
        await shrink?.finished.catch(noop);
        this.closing = false;
        this.setFull(false);
        shrink?.cancel();
    }

    /**
     * Changes the host at once, not at the next render, so it can be measured. The
     * host keeps its height, so the page does not move under the dialog.
     */
    private setFull(full: boolean): void {
        this.host.style.height = full ? `${this.host.offsetHeight}px` : '';
        this.host.classList.toggle('expanded', full);
        this.host.classList.remove('closing');
        this.expanded.set(full);
    }

    /**
     * Returns nothing: a `false` from a listener cancels the click, and with it the
     * file picker and the checkboxes inside.
     */
    protected backdrop(event: Event): void {
        if (event.target === event.currentTarget) void this.collapse();
    }

    /** Leaves full screen, not the ticket. */
    protected escape(event: Event): void {
        if (!this.expanded()) return;
        event.preventDefault();
        void this.collapse();
    }

    protected pickFile(): void {
        this.fileInput()?.nativeElement.click();
    }

    /** A click on the toolbar must not take the selection away. */
    protected keep(event: Event): void {
        if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
    }

    protected active(name: string, attributes?: Record<string, unknown>): boolean {
        this.version();
        return this.editor?.isActive(name, attributes) ?? false;
    }

    protected styleName(): string {
        for (const level of [1, 2, 3, 4, 5, 6]) {
            if (this.active('heading', { level })) return `Heading ${level}`;
        }
        return 'Normal text';
    }

    protected can(action: 'undo' | 'redo'): boolean {
        this.version();
        return this.editor?.can()[action]() ?? false;
    }

    protected toggle(menu: Exclude<Menu, null>): void {
        this.menu.update((open) => (open === menu ? null : menu));
    }

    /** Runs a toolbar command on the selection and closes any menu. */
    protected run(command: (chain: ReturnType<Editor['chain']>) => unknown): void {
        if (!this.editor) return;
        const chain = this.editor.chain().focus();
        command(chain);
        chain.run();
        this.menu.set(null);
    }

    protected insert(block: Block): void {
        this.menu.set(null);
        if (this.editor) {
            block.run(this.editor, () => this.pickFile());
        }
    }

    protected indent(way: 'sink' | 'lift'): void {
        const item = this.active('taskItem') ? 'taskItem' : 'listItem';
        this.run((c) => (way === 'sink' ? c.sinkListItem(item) : c.liftListItem(item)));
    }

    protected linkAddress(): string {
        this.version();
        return this.editor?.getAttributes('link')['href'] ?? '';
    }

    protected setLink(address: string): void {
        const typed = address.trim();
        if (!typed) {
            this.run((c) => c.extendMarkRange('link').unsetLink());
            return;
        }
        const href = /^(https?:\/\/|mailto:)/i.test(typed) ? typed : `https://${typed}`;
        this.run((c) =>
            this.editor?.state.selection.empty && !this.active('link')
                ? c.insertContent({
                      type: 'text',
                      text: typed,
                      marks: [{ type: 'link', attrs: { href } }],
                  })
                : c.extendMarkRange('link').setLink({ href }),
        );
    }

    protected choose(input: HTMLInputElement): void {
        this.take(input.files);
        input.value = '';
    }

    /** Uploads the files and puts each in the reply. True if there were any. */
    take(list: FileList | null | undefined): boolean {
        const files = [...(list ?? [])];
        if (!files.length || !this.editable()) return false;
        this.problem.set('');
        for (const file of files) void this.upload(file);
        return true;
    }

    private async upload(file: File): Promise<void> {
        const image = (IMAGE_TYPES as readonly string[]).includes(file.type);
        const video = (VIDEO_TYPES as readonly string[]).includes(file.type);
        const limit = image ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
        if (!image && !video) {
            this.problem.set('Only PNG, JPEG, GIF, WebP, MP4 and WebM files.');
            return;
        }
        // Counted from the start, so the reply cannot be sent without the file.
        this.count(1);
        try {
            const ready = image ? await fitImage(file, limit) : file;
            if (ready.size > limit) {
                this.problem.set(`${file.name} is over ${limit / 1024 / 1024} MB.`);
                return;
            }
            const saved = await firstValueFrom(this.api.attach(this.ticketId(), ready));
            this.files.remember(saved.id, ready);
            this.place(image ? 'image' : 'video', saved);
        } catch (error) {
            this.problem.set(errorMessage(error));
        } finally {
            this.count(-1);
        }
    }

    /** Puts an uploaded file in the reply and selects it, with its buttons. */
    private place(type: 'image' | 'video', saved: Attachment): void {
        const editor = this.editor;
        if (!editor) return;
        const src = `${ATTACHMENT_PREFIX}${saved.id}`;
        const nodes = [
            {
                type,
                attrs: { src, [type === 'image' ? 'alt' : 'title']: saved.name },
            },
            { type: 'paragraph' },
        ];
        const { selection } = editor.state;
        const chain = editor.chain().focus();
        // Inserting over a selected file would replace it.
        if (selection instanceof NodeSelection) {
            chain.insertContentAt(selection.to, nodes);
        } else {
            chain.insertContent(nodes);
        }
        chain.run();
        editor.state.doc.descendants((node, at) => {
            if (node.attrs['src'] === src) editor.commands.setNodeSelection(at);
        });
    }

    /** Typing while a file is selected goes after it instead of replacing it. */
    private typeAfterFile(event: KeyboardEvent): void {
        const selection = this.editor?.state.selection;
        if (!(selection instanceof NodeSelection)) return;
        if (event.key.length !== 1 || event.ctrlKey || event.metaKey) return;
        const after = selection.to;
        const chain = this.editor?.chain();
        // Two files can sit together, with no line to type on between them.
        if (!this.editor?.state.doc.nodeAt(after)?.isTextblock) {
            chain?.insertContentAt(after, { type: 'paragraph' });
        }
        chain?.setTextSelection(after + 1).run();
    }

    private count(change: number): void {
        this.pending.update((n) => n + change);
        this.uploading.emit(this.pending() > 0);
    }
}
