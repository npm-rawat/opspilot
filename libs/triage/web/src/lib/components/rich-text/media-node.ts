import { type Editor, mergeAttributes, Node } from '@tiptap/core';
import { ATTACHMENT_PREFIX } from '@opspilot/triage/contracts';

/** The floating buttons of a selected image or video. `width` is in percent. */
const SIZES = [
    { label: 'Small', width: 33, icon: 'M8 9h8v6H8z' },
    { label: 'Medium', width: 66, icon: 'M5.5 7h13v10h-13z' },
    { label: 'Full width', width: null, icon: 'M3 4.5h18v15H3z' },
];
const BIN = 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5';

function button(label: string, icon: string, press: () => void): HTMLButtonElement {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', icon);
    svg.append(path);
    const element = document.createElement('button');
    element.type = 'button';
    element.title = label;
    element.setAttribute('aria-label', label);
    element.append(svg);
    // Pressing a button must not take the selection away from the file.
    element.addEventListener('mousedown', (event) => event.preventDefault());
    element.addEventListener('click', press);
    return element;
}

function toolbar(editor: Editor, name: string, position: () => number | undefined) {
    const chain = (at: number) => editor.chain().focus().setNodeSelection(at);
    const sizes = SIZES.map(({ label, width, icon }) =>
        button(label, icon, () => {
            const at = position();
            if (at === undefined) return;
            chain(at).updateAttributes(name, { width }).setNodeSelection(at).run();
        }),
    );
    const remove = button('Delete', BIN, () => {
        const at = position();
        if (at !== undefined) chain(at).deleteSelection().run();
    });
    const element = document.createElement('div');
    element.className = 'media-tools';
    element.setAttribute('role', 'toolbar');
    element.setAttribute('aria-label', 'Media size');
    element.append(...sizes, document.createElement('i'), remove);
    const mark = (current: number | null) =>
        sizes.forEach((size, i) =>
            size.setAttribute('aria-pressed', String(SIZES[i].width === current)),
        );
    return { element, mark };
}

/** An image or a video. `width` is a share of the line, in percent. */
export function mediaNode(
    name: 'image' | 'video',
    resolve: (src: string) => Promise<string>,
) {
    const tag = name === 'image' ? 'img' : 'video';
    return Node.create({
        name,
        group: 'block',
        atom: true,
        draggable: true,
        addAttributes: () => ({
            src: { default: null },
            alt: { default: null },
            title: { default: null },
            width: { default: null },
        }),
        // Only our own files: an address pasted from elsewhere is left out.
        parseHTML: () => [{ tag: `${tag}[src^="${ATTACHMENT_PREFIX}"]` }],
        renderHTML: ({ HTMLAttributes }) => [tag, mergeAttributes(HTMLAttributes)],
        addNodeView:
            () =>
            ({ node, editor, getPos }) => {
                const box = document.createElement('div');
                box.className = 'media-box';
                const element = document.createElement(tag);
                element.className = 'media';
                const { src, alt, title } = node.attrs;
                if (element instanceof HTMLVideoElement) {
                    element.controls = true;
                    element.title = title ?? '';
                } else {
                    element.alt = alt ?? '';
                }
                resolve(src).then(
                    (url) => (element.src = url),
                    () => element.classList.add('missing'),
                );
                const tools = toolbar(editor, name, getPos);
                box.append(element, tools.element);
                const size = (width: number | null) => {
                    box.style.width = width ? `${Number(width)}%` : '';
                    box.classList.toggle('sized', !!width);
                    tools.mark(width);
                };
                size(node.attrs['width']);
                return {
                    dom: box,
                    update: (next) => {
                        if (next.type !== node.type || next.attrs['src'] !== src) {
                            return false;
                        }
                        size(next.attrs['width']);
                        return true;
                    },
                    stopEvent: (event) =>
                        tools.element.contains(event.target as globalThis.Node),
                    ignoreMutation: () => true,
                };
            },
    });
}
