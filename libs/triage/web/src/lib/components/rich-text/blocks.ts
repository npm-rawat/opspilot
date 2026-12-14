import type { Editor } from '@tiptap/core';
import { PANEL_KINDS } from '@opspilot/triage/contracts';

/** Something that can be inserted, from the toolbar or by typing `/`. */
export interface Block {
    name: string;
    hint: string;
    /** `pickFile` opens the file chooser. */
    run: (editor: Editor, pickFile: () => void) => void;
}

const chain = (editor: Editor) => editor.chain().focus();
const title = (word: string) => word[0].toUpperCase() + word.slice(1);

export const BLOCKS: readonly Block[] = [
    {
        name: 'Image or video',
        hint: 'Upload a file',
        run: (_, pickFile) => pickFile(),
    },
    {
        name: 'Heading 1',
        hint: '# and space',
        run: (e) => chain(e).setHeading({ level: 1 }).run(),
    },
    {
        name: 'Heading 2',
        hint: '## and space',
        run: (e) => chain(e).setHeading({ level: 2 }).run(),
    },
    {
        name: 'Heading 3',
        hint: '### and space',
        run: (e) => chain(e).setHeading({ level: 3 }).run(),
    },
    {
        name: 'Bullet list',
        hint: '- and space',
        run: (e) => chain(e).toggleBulletList().run(),
    },
    {
        name: 'Numbered list',
        hint: '1. and space',
        run: (e) => chain(e).toggleOrderedList().run(),
    },
    {
        name: 'Action items',
        hint: '[] and space',
        run: (e) => chain(e).toggleTaskList().run(),
    },
    {
        name: 'Table',
        hint: '3 by 3',
        run: (e) => chain(e).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
    },
    {
        name: 'Code block',
        hint: '``` and space',
        run: (e) => chain(e).toggleCodeBlock().run(),
    },
    {
        name: 'Quote',
        hint: '> and space',
        run: (e) => chain(e).toggleBlockquote().run(),
    },
    { name: 'Divider', hint: '---', run: (e) => chain(e).setHorizontalRule().run() },
    ...PANEL_KINDS.map(
        (kind): Block => ({
            name: `${title(kind)} panel`,
            hint: 'Coloured box',
            run: (e) => chain(e).toggleWrap('panel', { kind }).run(),
        }),
    ),
    {
        name: 'Date',
        hint: 'Today',
        run: (e) =>
            chain(e)
                .insertContent(
                    new Date().toLocaleDateString('en-GB', { dateStyle: 'medium' }),
                )
                .run(),
    },
];
