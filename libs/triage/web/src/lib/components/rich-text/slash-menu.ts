import { Extension } from '@tiptap/core';
import Suggestion, { type SuggestionProps } from '@tiptap/suggestion';
import { type Block, BLOCKS } from './blocks';

/** The list that opens on `/`: arrows move, Enter inserts, Escape closes. */
export function slashMenu(pickFile: () => void) {
    return Extension.create({
        name: 'slashMenu',
        addProseMirrorPlugins() {
            let box: HTMLElement | null = null;
            let current: SuggestionProps<Block> | null = null;
            let selected = 0;
            const close = () => {
                box?.remove();
                box = null;
            };
            const paint = () => {
                const props = current;
                if (!box || !props) return;
                box.replaceChildren(
                    ...props.items.map((item, i) => {
                        const button = document.createElement('button');
                        button.type = 'button';
                        button.setAttribute('role', 'option');
                        button.setAttribute('aria-selected', String(i === selected));
                        button.textContent = item.name;
                        const hint = document.createElement('small');
                        hint.textContent = item.hint;
                        button.append(hint);
                        button.onmousedown = (event) => {
                            event.preventDefault();
                            props.command(item);
                        };
                        return button;
                    }),
                );
                box.hidden = !props.items.length;
                const at = props.clientRect?.();
                if (at) {
                    const below = at.bottom + 6 + box.offsetHeight < innerHeight;
                    box.style.top = `${below ? at.bottom + 6 : at.top - box.offsetHeight - 6}px`;
                    box.style.left = `${Math.min(at.left, innerWidth - box.offsetWidth - 8)}px`;
                }
                box.children[selected]?.scrollIntoView?.({ block: 'nearest' });
            };
            const show = (props: SuggestionProps<Block>) => {
                current = props;
                selected = 0;
                paint();
            };
            return [
                Suggestion<Block>({
                    editor: this.editor,
                    char: '/',
                    items: ({ query }) =>
                        BLOCKS.filter((b) =>
                            b.name.toLowerCase().includes(query.toLowerCase()),
                        ),
                    command: ({ editor, range, props }) => {
                        editor.chain().focus().deleteRange(range).run();
                        props.run(editor, pickFile);
                    },
                    render: () => ({
                        onStart: (props) => {
                            // On the body, so no panel around the editor can clip it.
                            box = document.createElement('div');
                            box.className = 'ops-slash';
                            box.setAttribute('role', 'listbox');
                            box.setAttribute('aria-label', 'Insert');
                            document.body.append(box);
                            show(props);
                        },
                        onUpdate: show,
                        onKeyDown: ({ event }) => {
                            const count = current?.items.length ?? 0;
                            if (event.key === 'Escape') {
                                close();
                                return true;
                            }
                            if (!box || !count) return false;
                            if (event.key === 'Enter') {
                                current?.command(current.items[selected]);
                                return true;
                            }
                            const step =
                                event.key === 'ArrowDown'
                                    ? 1
                                    : event.key === 'ArrowUp'
                                      ? -1
                                      : 0;
                            if (!step) return false;
                            selected = (selected + step + count) % count;
                            paint();
                            return true;
                        },
                        onExit: close,
                    }),
                }),
            ];
        },
    });
}
