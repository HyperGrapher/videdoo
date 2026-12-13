import type { SyncApi } from '@convex-dev/prosemirror-sync';
import { useTiptapSync } from '@convex-dev/prosemirror-sync/tiptap';
import { EMPTY_NOTES, notesExtensions, type NotebookSection } from '@videdoo/shared';
import type { JSONContent } from '@tiptap/core';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import {
  BoldIcon,
  Heading2Icon,
  ItalicIcon,
  ListChecksIcon,
  ListIcon,
  ListOrderedIcon,
  TableIcon,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from './ui/button';

/**
 * The shared notes editor: a Tiptap editor synced through Convex (`@convex-dev/prosemirror-sync`).
 * The same component serves the lesson notes and the notebook, in the web room, the studio and the
 * notebook pages. A document nobody has written yet starts from `template`.
 */
export function NotesEditor({
  syncApi,
  docId,
  editable,
  label,
  template = EMPTY_NOTES,
  onAddToNotebook,
  testId,
}: {
  syncApi: SyncApi;
  docId: string;
  /** False after the 24 hours: the text can still be read and selected. */
  editable: boolean;
  /** The accessible name of the writing area. */
  label: string;
  template?: JSONContent;
  /** When given, the toolbar offers "Add selection to notebook" for the selected text. */
  onAddToNotebook?: (section: NotebookSection, text: string) => Promise<void>;
  testId?: string;
}) {
  const { t } = useTranslation('common');
  const sync = useTiptapSync(syncApi, docId);
  const created = useRef<string | null>(null);

  // A document nobody has opened yet is created from the template (the server checks who may).
  const { isLoading, initialContent, create } = sync;
  useEffect(() => {
    if (!isLoading && initialContent === null && create && created.current !== docId) {
      created.current = docId;
      void create(template);
    }
  }, [isLoading, initialContent, create, docId, template]);

  if (sync.isLoading || sync.initialContent === null || !sync.extension) {
    return (
      <output className="block text-sm text-muted-foreground" data-testid={testId}>
        {t('notes.loading')}
      </output>
    );
  }
  return (
    <EditorBody
      key={docId}
      extension={sync.extension}
      content={sync.initialContent}
      editable={editable}
      label={label}
      onAddToNotebook={onAddToNotebook}
      testId={testId}
    />
  );
}

type Extension = NonNullable<ReturnType<typeof useTiptapSync>['extension']>;

function EditorBody({
  extension,
  content,
  editable,
  label,
  onAddToNotebook,
  testId,
}: {
  extension: Extension;
  content: NonNullable<ReturnType<typeof useTiptapSync>['initialContent']>;
  editable: boolean;
  label: string;
  onAddToNotebook?: (section: NotebookSection, text: string) => Promise<void>;
  testId?: string;
}) {
  const { t } = useTranslation('common');
  const editor = useEditor({
    extensions: [...notesExtensions, extension],
    content,
    editable,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': label,
        'aria-readonly': String(!editable),
        'data-testid': 'notes-text',
      },
    },
  });

  useEffect(() => {
    if (editor && editor.isEditable !== editable) {
      editor.setEditable(editable);
      editor.view.dom.setAttribute('aria-readonly', String(!editable));
    }
  }, [editor, editable]);

  return (
    <div className="notes-editor flex flex-col gap-2" data-testid={testId}>
      {editable ? (
        <Toolbar editor={editor} onAddToNotebook={onAddToNotebook} />
      ) : (
        <p className="text-sm text-muted-foreground" data-testid="notes-locked">
          {t('notes.locked')}
        </p>
      )}
      <div className="rounded-lg border bg-card text-card-foreground">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}

const VOCAB_TABLE = { rows: 3, cols: 3, withHeaderRow: true } as const;

function Toolbar({
  editor,
  onAddToNotebook,
}: {
  editor: Editor | null;
  onAddToNotebook?: (section: NotebookSection, text: string) => Promise<void>;
}) {
  const { t } = useTranslation('common');
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e?.isActive('bold') ?? false,
      italic: e?.isActive('italic') ?? false,
      heading: e?.isActive('heading', { level: 2 }) ?? false,
      bullet: e?.isActive('bulletList') ?? false,
      ordered: e?.isActive('orderedList') ?? false,
      tasks: e?.isActive('taskList') ?? false,
      selected: e ? e.state.doc.textBetween(e.state.selection.from, e.state.selection.to, ' ') : '',
    }),
  });
  if (!editor || !state) return null;
  const buttons = [
    {
      id: 'bold',
      label: t('notes.toolbar.bold'),
      icon: BoldIcon,
      active: state.bold,
      run: () => editor.chain().focus().toggleBold().run(),
    },
    {
      id: 'italic',
      label: t('notes.toolbar.italic'),
      icon: ItalicIcon,
      active: state.italic,
      run: () => editor.chain().focus().toggleItalic().run(),
    },
    {
      id: 'heading',
      label: t('notes.toolbar.heading'),
      icon: Heading2Icon,
      active: state.heading,
      run: () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
    },
    {
      id: 'bullets',
      label: t('notes.toolbar.bullets'),
      icon: ListIcon,
      active: state.bullet,
      run: () => editor.chain().focus().toggleBulletList().run(),
    },
    {
      id: 'numbers',
      label: t('notes.toolbar.numbers'),
      icon: ListOrderedIcon,
      active: state.ordered,
      run: () => editor.chain().focus().toggleOrderedList().run(),
    },
    {
      id: 'checklist',
      label: t('notes.toolbar.checklist'),
      icon: ListChecksIcon,
      active: state.tasks,
      run: () => editor.chain().focus().toggleTaskList().run(),
    },
    {
      id: 'table',
      label: t('notes.toolbar.table'),
      icon: TableIcon,
      active: false,
      run: () => editor.chain().focus().insertTable(VOCAB_TABLE).run(),
    },
  ];
  const selected = state.selected.trim();

  return (
    <div className="flex flex-wrap items-center gap-1">
      <div role="toolbar" aria-label={t('notes.toolbar.label')} className="flex flex-wrap gap-1">
        {buttons.map((button) => (
          <Button
            key={button.id}
            type="button"
            size="icon-sm"
            variant={button.active ? 'secondary' : 'ghost'}
            aria-label={button.label}
            aria-pressed={button.active}
            title={button.label}
            data-testid={`notes-${button.id}`}
            onClick={button.run}
          >
            <button.icon aria-hidden="true" />
          </Button>
        ))}
      </div>
      {onAddToNotebook ? (
        <fieldset
          aria-label={t('notes.addSelection.label')}
          className="ms-auto flex flex-wrap items-center gap-1"
        >
          {(['vocabulary', 'corrections'] as const).map((section) => (
            <Button
              key={section}
              type="button"
              size="sm"
              variant="outline"
              disabled={selected === ''}
              data-testid={`add-selection-${section}`}
              onClick={() => void onAddToNotebook(section, selected)}
            >
              {t(`notes.addSelection.${section}`)}
            </Button>
          ))}
        </fieldset>
      ) : null}
    </div>
  );
}
