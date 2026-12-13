import { Node } from '@tiptap/pm/model';
import { describe, expect, it } from 'vitest';
import {
  appendToNotebookSection,
  lessonDocId,
  notebookDocId,
  notebookTemplate,
  notesEditable,
  notesSchema,
  parseDocId,
  NOTES_EDIT_WINDOW_MS,
} from './notes';

function template(language = 'en') {
  return Node.fromJSON(notesSchema, notebookTemplate(language));
}

function apply(doc: Node, section: 'vocabulary' | 'corrections' | 'homework', text: string) {
  const tr = appendToNotebookSection(doc, section, text);
  expect(tr).not.toBeNull();
  tr!.doc.check();
  return tr!.doc;
}

describe('document ids', () => {
  it('round-trips lesson and notebook ids', () => {
    expect(parseDocId(lessonDocId('abc'))).toEqual({ kind: 'lesson', lessonId: 'abc' });
    expect(parseDocId(notebookDocId('t1', 's1'))).toEqual({
      kind: 'notebook',
      teacherId: 't1',
      studentId: 's1',
    });
  });
  it('refuses anything else', () => {
    for (const id of ['', 'lesson', 'lesson:', 'pair:a', 'pair:a:', 'x:a:b', 'lesson:a:b']) {
      expect(parseDocId(id)).toBeNull();
    }
  });
});

describe('notesEditable', () => {
  const lesson = { status: 'completed', endsAt: 1_000_000 };
  it('is editable until 24 hours after the end', () => {
    expect(notesEditable(lesson, lesson.endsAt + NOTES_EDIT_WINDOW_MS)).toBe(true);
    expect(notesEditable(lesson, lesson.endsAt + NOTES_EDIT_WINDOW_MS + 1)).toBe(false);
  });
  it('is editable before the lesson, for preparing', () => {
    expect(notesEditable({ status: 'confirmed', endsAt: 5_000_000 }, 0)).toBe(true);
  });
  it('is not editable for a lesson that will not happen', () => {
    for (const status of ['declined', 'expired', 'cancelled_by_student', 'cancelled_by_teacher']) {
      expect(notesEditable({ status, endsAt: 1_000_000 }, 0)).toBe(false);
    }
  });
});

describe('notebook template', () => {
  it('builds a valid document in both languages', () => {
    for (const language of ['en', 'tr']) template(language).check();
    expect(template('tr').textContent).toContain('Kelimeler');
  });
});

describe('appendToNotebookSection', () => {
  it('fills the empty template row first, then adds rows', () => {
    let doc = apply(template(), 'vocabulary', 'la mesa');
    expect(doc.toString()).toContain('la mesa');
    const rows = () => doc.child(1).childCount;
    expect(rows()).toBe(2);
    doc = apply(doc, 'vocabulary', 'el libro');
    expect(rows()).toBe(3);
    expect(doc.child(1).lastChild?.firstChild?.textContent).toBe('el libro');
    expect(doc.child(1).lastChild?.childCount).toBe(3);
  });

  it('fills the empty list item, then adds items to Corrections', () => {
    let doc = apply(template(), 'corrections', 'I goed -> I went');
    expect(doc.child(3).childCount).toBe(1);
    doc = apply(doc, 'corrections', 'He have -> He has');
    expect(doc.child(3).childCount).toBe(2);
    expect(doc.child(3).lastChild?.textContent).toBe('He have -> He has');
  });

  it('adds unchecked checklist items to Homework', () => {
    let doc = apply(template(), 'homework', 'Write 5 sentences');
    doc = apply(doc, 'homework', 'Read chapter 2');
    const list = doc.child(5);
    expect(list.type.name).toBe('taskList');
    expect(list.childCount).toBe(2);
    expect(list.lastChild?.attrs.checked).toBe(false);
  });

  it('keeps the sections in place and only touches the chosen one', () => {
    const before = template();
    const doc = apply(before, 'corrections', 'text');
    expect(doc.child(0).textContent).toBe(before.child(0).textContent);
    expect(doc.child(1).eq(before.child(1))).toBe(true);
    expect(doc.child(5).eq(before.child(5))).toBe(true);
  });

  it('trims, collapses spaces, caps the length and ignores empty text', () => {
    expect(appendToNotebookSection(template(), 'corrections', '   \n ')).toBeNull();
    const doc = apply(template(), 'corrections', `  a   b \n c ${'x'.repeat(900)}`);
    expect(doc.child(3).lastChild?.textContent.startsWith('a b c x')).toBe(true);
    expect(doc.child(3).lastChild!.textContent.length).toBe(500);
  });

  it('gives up on a document without the three sections', () => {
    const plain = Node.fromJSON(notesSchema, { type: 'doc', content: [{ type: 'paragraph' }] });
    for (const section of ['vocabulary', 'corrections', 'homework'] as const) {
      expect(appendToNotebookSection(plain, section, 'x')).toBeNull();
    }
  });
});
