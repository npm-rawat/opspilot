import { type Extensions, Node } from '@tiptap/core';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { TableKit } from '@tiptap/extension-table';
import { Color, TextStyle } from '@tiptap/extension-text-style';
import { Placeholder } from '@tiptap/extensions';
import StarterKit from '@tiptap/starter-kit';
import { mediaNode } from './media-node';

/** Jira's coloured note boxes. */
const Panel = Node.create({
    name: 'panel',
    group: 'block',
    content: 'block+',
    defining: true,
    addAttributes: () => ({
        kind: {
            default: 'info',
            parseHTML: (element) => element.getAttribute('data-panel'),
            renderHTML: ({ kind }) => ({ 'data-panel': kind }),
        },
    }),
    parseHTML: () => [{ tag: 'div[data-panel]' }],
    renderHTML: ({ HTMLAttributes }) => ['div', HTMLAttributes, 0],
});

export function editorExtensions(resolve: (src: string) => Promise<string>): Extensions {
    return [
        StarterKit.configure({
            link: {
                openOnClick: false,
                defaultProtocol: 'https',
                isAllowedUri: (url) => /^(https?:\/\/|mailto:)/i.test(url),
            },
        }),
        TaskList,
        TaskItem.configure({ nested: true }),
        TableKit.configure({ table: { resizable: true } }),
        TextStyle,
        Color,
        Placeholder.configure({ placeholder: 'Write your reply, or type / to insert' }),
        Panel,
        mediaNode('image', resolve),
        mediaNode('video', resolve),
    ];
}
