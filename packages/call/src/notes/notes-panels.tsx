import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import {
  NOTEBOOK_ADD_ARG_MAX_CHARS,
  notebookTemplate,
  type NotebookSection,
} from '@videdoo/shared';
import { NotesEditor } from '@videdoo/ui/components/notes-editor';
import { useMutation, useQuery } from 'convex/react';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CountdownChip } from '@videdoo/ui/patterns';
import { errorCode } from '../lib/errors';
import { useDateTime } from '../lib/use-date-time';

/** The result of "Add to notebook", shown under the editor for a screen reader and the eyes. */
function useAddToNotebook(lessonId: Id<'lessons'>) {
  const { t } = useTranslation('common');
  const add = useMutation(api.notes.addToNotebook);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const addText = useCallback(
    async (section: NotebookSection, text: string) => {
      try {
        await add({ lessonId, section, text: text.slice(0, NOTEBOOK_ADD_ARG_MAX_CHARS) });
        setStatus({ ok: true, text: t('notes.addSelection.done') });
      } catch (failure) {
        const code = errorCode(failure);
        setStatus({
          ok: false,
          text: t(`notes.errors.${code}`, { defaultValue: t('notes.addSelection.failed') }),
        });
      }
    },
    [add, lessonId, t],
  );
  return { addText, status };
}

function Status({ status }: { status: { ok: boolean; text: string } | null }) {
  return (
    <output
      className={`block text-xs ${status?.ok === false ? 'text-destructive' : 'text-muted-foreground'}`}
      data-testid="notes-status"
    >
      {status?.text}
    </output>
  );
}

/** This lesson's notes: both people write; read-only 24 hours after the lesson. */
export function LessonNotesPanel({ lessonId }: { lessonId: Id<'lessons'> }) {
  const { t } = useTranslation('common');
  const formatDateTime = useDateTime();
  const info = useQuery(api.notes.lessonNotes, { lessonId });
  const { addText, status } = useAddToNotebook(lessonId);
  if (info === undefined) {
    return <output className="text-sm text-muted-foreground">{t('notes.loading')}</output>;
  }
  return (
    <section aria-label={t('notes.lessonLabel')} className="flex flex-col gap-2">
      <NotesEditor
        syncApi={api.notes}
        docId={info.docId}
        editable={info.editable}
        label={t('notes.lessonLabel')}
        onAddToNotebook={info.notebookEditable ? addText : undefined}
        testId="lesson-notes"
      />
      {info.editable ? (
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <CountdownChip until={info.lockedAt} label={(time) => t('notes.editableFor', { time })} />
          <span>{t('notes.editableUntil', { time: formatDateTime(info.lockedAt) })}</span>
        </p>
      ) : null}
      <Status status={status} />
    </section>
  );
}

/** The notebook of the pair, seen from one of their lessons. */
export function NotebookPanel({ lessonId }: { lessonId: Id<'lessons'> }) {
  const { t, i18n } = useTranslation('common');
  const info = useQuery(api.notes.lessonNotes, { lessonId });
  const template = useMemo(() => notebookTemplate(i18n.language), [i18n.language]);
  if (info === undefined) {
    return <output className="text-sm text-muted-foreground">{t('notes.loading')}</output>;
  }
  if (!info.notebookEditable) {
    return <p className="text-sm text-muted-foreground">{t('notebooks.notFound')}</p>;
  }
  return (
    <section aria-label={t('notes.notebookLabel')}>
      <NotesEditor
        syncApi={api.notes}
        docId={info.notebookDocId}
        editable
        label={t('notes.notebookLabel')}
        template={template}
        testId="notebook"
      />
    </section>
  );
}

/** A notebook on its own page, by document id. */
export function NotebookEditor({ docId, name }: { docId: string; name: string }) {
  const { t, i18n } = useTranslation('common');
  const template = useMemo(() => notebookTemplate(i18n.language), [i18n.language]);
  return (
    <NotesEditor
      syncApi={api.notes}
      docId={docId}
      editable
      label={t('notebooks.with', { name })}
      template={template}
      testId="notebook"
    />
  );
}

export { useAddToNotebook };
