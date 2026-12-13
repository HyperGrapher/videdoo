import { getSchema, type AnyExtension, type JSONContent } from '@tiptap/core';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { TableKit } from '@tiptap/extension-table';
import type { Node } from '@tiptap/pm/model';
import { Transform } from '@tiptap/pm/transform';
import StarterKit from '@tiptap/starter-kit';
import { HOUR_MS } from './availability';

/**
 * Shared notes (decisions 9, L2). Both the editor in the browser and the Convex functions build
 * the document schema from this one list of extensions, so a document edited on one side always
 * fits the other. Pure TypeScript: no DOM.
 */
export const notesExtensions: AnyExtension[] = [
  // Headings 2 and 3 only; the sync extension handles history, so the editor's own is off.
  StarterKit.configure({ heading: { levels: [2, 3] }, undoRedo: false }),
  TableKit.configure({ table: { resizable: false } }),
  TaskList,
  TaskItem.configure({ nested: false }),
];

export const notesSchema = getSchema(notesExtensions);

/** Lesson notes stay editable until this long after the lesson ends (decision A4). */
export const NOTES_EDIT_WINDOW_MS = 24 * HOUR_MS;

/** Lesson statuses where the lesson will not happen: nothing to write notes for. */
const NO_NOTES_STATUSES = new Set([
  'declined',
  'expired',
  'cancelled_by_student',
  'cancelled_by_teacher',
]);

/** Whether the lesson's notes can be edited now: from booking until 24 h after the end. */
export function notesEditable(
  lesson: { status: string; endsAt: number },
  now: number,
  windowMs: number = NOTES_EDIT_WINDOW_MS,
): boolean {
  return !NO_NOTES_STATUSES.has(lesson.status) && now <= lesson.endsAt + windowMs;
}

// --- Document ids ---

export type NotesDocRef =
  { kind: 'lesson'; lessonId: string } | { kind: 'notebook'; teacherId: string; studentId: string };

/** `lesson:<lessonId>` for one lesson's notes, `pair:<teacherId>:<studentId>` for the notebook. */
export function lessonDocId(lessonId: string): string {
  return `lesson:${lessonId}`;
}
export function notebookDocId(teacherId: string, studentId: string): string {
  return `pair:${teacherId}:${studentId}`;
}

export function parseDocId(id: string): NotesDocRef | null {
  const parts = id.split(':');
  if (parts[0] === 'lesson' && parts.length === 2 && parts[1]) {
    return { kind: 'lesson', lessonId: parts[1] };
  }
  if (parts[0] === 'pair' && parts.length === 3 && parts[1] && parts[2]) {
    return { kind: 'notebook', teacherId: parts[1], studentId: parts[2] };
  }
  return null;
}

// --- Content ---

export const EMPTY_NOTES: JSONContent = { type: 'doc', content: [{ type: 'paragraph' }] };

export const NOTEBOOK_SECTIONS = ['vocabulary', 'corrections', 'homework'] as const;
export type NotebookSection = (typeof NOTEBOOK_SECTIONS)[number];

const SECTION_TITLES = {
  en: {
    vocabulary: 'Vocabulary',
    corrections: 'Corrections',
    homework: 'Homework',
    columns: ['Word', 'Meaning', 'Example'],
  },
  tr: {
    vocabulary: 'Kelimeler',
    corrections: 'Düzeltmeler',
    homework: 'Ödev',
    columns: ['Kelime', 'Anlamı', 'Örnek'],
  },
} as const;
type TitleLanguage = keyof typeof SECTION_TITLES;

function paragraph(text?: string): JSONContent {
  return text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' };
}

function tableRow(cells: (string | undefined)[], header = false): JSONContent {
  return {
    type: 'tableRow',
    content: cells.map((text) => ({
      type: header ? 'tableHeader' : 'tableCell',
      content: [paragraph(text)],
    })),
  };
}

/**
 * The template of a new notebook: Vocabulary (a table: word, meaning, example), Corrections (a
 * list) and Homework (a checklist). The three sections are found again by their order, not by
 * their titles, so the titles can be in any language.
 */
export function notebookTemplate(language: string): JSONContent {
  const titles = SECTION_TITLES[language === 'tr' ? 'tr' : ('en' as TitleLanguage)];
  return {
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: titles.vocabulary }],
      },
      {
        type: 'table',
        content: [tableRow([...titles.columns], true), tableRow([undefined, undefined, undefined])],
      },
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: titles.corrections }],
      },
      { type: 'bulletList', content: [{ type: 'listItem', content: [paragraph()] }] },
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: titles.homework }] },
      {
        type: 'taskList',
        content: [{ type: 'taskItem', attrs: { checked: false }, content: [paragraph()] }],
      },
    ],
  };
}

/** The most text "add to notebook" accepts (longer is cut by the editor; the notebook keeps 500). */
export const NOTEBOOK_ADD_ARG_MAX_CHARS = 2000;

/** Longest text one "add to notebook" can append. */
export const NOTEBOOK_ADD_MAX_CHARS = 500;

function isBlank(node: Node): boolean {
  return node.textContent.trim() === '';
}

/**
 * Appends `text` to a section of the notebook and returns the change (null when the document does
 * not have the three-section shape, for example after someone deleted a heading).
 * Vocabulary gets a new table row with the text in the first cell; Corrections gets a list item;
 * Homework a checklist item. An empty row or item left from the template is filled instead.
 */
export function appendToNotebookSection(
  doc: Node,
  section: NotebookSection,
  rawText: string,
): Transform | null {
  const text = rawText.replace(/\s+/g, ' ').trim().slice(0, NOTEBOOK_ADD_MAX_CHARS);
  if (!text) return null;
  const schema = doc.type.schema;
  const index = NOTEBOOK_SECTIONS.indexOf(section);

  // The top-level nodes right after the section's heading, up to the next heading.
  let headings = -1;
  let start = -1;
  let end = doc.content.size;
  let found: { node: Node; pos: number } | null = null;
  doc.forEach((node, offset) => {
    if (node.type.name === 'heading') {
      headings += 1;
      if (headings === index + 1 && end === doc.content.size) end = offset;
      return;
    }
    if (headings === index && !found) {
      start = offset;
      found = { node, pos: offset };
    }
  });
  if (!found || start < 0) return null;
  const target = found as { node: Node; pos: number };
  const tr = new Transform(doc);
  const textNode = schema.text(text);

  if (section === 'vocabulary') {
    if (target.node.type.name !== 'table') return null;
    const table = target.node;
    const columns = table.firstChild?.childCount ?? 3;
    const last = table.lastChild;
    if (last && table.childCount > 1 && last.childCount > 0 && isBlank(last)) {
      // Fill the empty row left in the template.
      const cell = last.firstChild!;
      const cellPos = target.pos + 1 + (table.content.size - last.nodeSize) + 1;
      tr.replaceWith(
        cellPos + 1,
        cellPos + cell.nodeSize - 1,
        schema.nodes.paragraph!.create(null, textNode),
      );
      return tr;
    }
    const cells = Array.from({ length: columns }, (_, i) =>
      schema.nodes.tableCell!.create(
        null,
        schema.nodes.paragraph!.create(null, i === 0 ? textNode : undefined),
      ),
    );
    const row = schema.nodes.tableRow!.create(null, cells);
    tr.insert(target.pos + target.node.nodeSize - 1, row);
    return tr;
  }

  const listName = section === 'corrections' ? 'bulletList' : 'taskList';
  if (target.node.type.name !== listName) return null;
  const itemType = section === 'corrections' ? schema.nodes.listItem! : schema.nodes.taskItem!;
  const paragraphNode = schema.nodes.paragraph!.create(null, textNode);
  const last = target.node.lastChild;
  if (last && isBlank(last)) {
    const itemPos = target.pos + 1 + (target.node.content.size - last.nodeSize);
    tr.replaceWith(itemPos + 1, itemPos + last.nodeSize - 1, paragraphNode);
    return tr;
  }
  const item = itemType.create(section === 'homework' ? { checked: false } : null, paragraphNode);
  tr.insert(target.pos + target.node.nodeSize - 1, item);
  return tr;
}
