import type { Page } from '@playwright/test';
import { convexRun } from './support/clerk-users';
import { noAxeViolations } from './support/axe';
import { closeRig, joinBoth, openRig } from './support/call-rig';
import { authTest as test, expect } from './support/fixtures';

const notes = (page: Page) => page.getByTestId('notes-text');

/** Writes at the end of the text in the notes (the editor keeps the caret where it was). */
async function write(page: Page, text: string) {
  await notes(page).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(text);
}

async function sendChat(page: Page, text: string) {
  await page.getByTestId('tab-chat').click();
  await page.getByTestId('chat-input').fill(text);
  await page.getByTestId('chat-send').click();
  await expect(page.getByTestId('chat-message').filter({ hasText: text })).toBeVisible();
}

test.describe('shared notes and the notebook', () => {
  test.setTimeout(240_000);

  test('both write the lesson notes, add to the notebook, and the record stays after the lesson', async ({
    browser,
    baseURL,
  }) => {
    const rig = await openRig(browser, baseURL!);
    try {
      await joinBoth(rig);
      await rig.teacher.getByTestId('tab-notes').click();
      await expect(notes(rig.teacher)).toBeVisible();
      await expect(notes(rig.student)).toBeVisible();

      // Two browsers editing the same document converge.
      await write(rig.teacher, 'Greetings and numbers.');
      await expect(notes(rig.student)).toContainText('Greetings and numbers.');
      await write(rig.student, ' Homework: five sentences.');
      await expect(notes(rig.teacher)).toContainText(
        'Greetings and numbers. Homework: five sentences.',
      );
      await expect(notes(rig.student)).toContainText(
        'Greetings and numbers. Homework: five sentences.',
      );

      // The text can be formatted: a checklist item appears.
      await rig.student.getByTestId('notes-checklist').click();
      await expect(notes(rig.student).locator('ul[data-type="taskList"]')).toHaveCount(1);
      await rig.student.getByTestId('notes-checklist').click();

      // Accessible: named textbox, toolbar, both themes.
      await expect(notes(rig.student)).toHaveAccessibleName('Lesson notes');
      await expect(rig.student.getByRole('toolbar', { name: 'Text formatting' })).toBeVisible();
      await noAxeViolations(rig.student);
      await rig.student.emulateMedia({ colorScheme: 'dark' });
      await noAxeViolations(rig.student);
      await rig.student.emulateMedia({ colorScheme: 'light' });

      // A chat message goes to the notebook's vocabulary with one click.
      await sendChat(rig.student, 'la mesa means the table');
      await rig.teacher.getByTestId('tab-chat').click();
      await expect(
        rig.teacher.getByTestId('chat-message').filter({ hasText: 'la mesa' }),
      ).toBeVisible();
      await rig.teacher.getByTestId('chat-add-to-notebook').click();
      await rig.teacher.getByTestId('chat-add-vocabulary').click();
      await expect(rig.teacher.getByTestId('chat-notebook-status')).toHaveText(
        'Added to the notebook.',
      );
      await rig.teacher.getByTestId('tab-notebook').click();
      await expect(rig.teacher.getByTestId('notebook')).toContainText('la mesa means the table');
      await expect(rig.teacher.getByTestId('notebook').locator('table')).toHaveCount(1);

      // Selected text in the lesson notes goes to Corrections.
      await rig.student.getByTestId('tab-notes').click();
      await notes(rig.student).click();
      await rig.student.keyboard.press('Control+A');
      await rig.student.getByTestId('add-selection-corrections').click();
      await expect(rig.student.getByTestId('notes-status')).toHaveText('Added to the notebook.');
      await rig.student.getByTestId('tab-notebook').click();
      const notebook = rig.student.getByTestId('notebook');
      await expect(notebook).toContainText('la mesa means the table');
      await expect(notebook).toContainText('Greetings and numbers.');
      await noAxeViolations(rig.student);

      // The student edits the notebook; the teacher sees it.
      await rig.student.getByTestId('notebook').getByTestId('notes-text').click();
      await rig.student.keyboard.press('Control+End');
      await rig.student.keyboard.type('Learn the days of the week');
      await rig.teacher.getByTestId('tab-notebook').click();
      await expect(rig.teacher.getByTestId('notebook')).toContainText('Learn the days of the week');

      // Outside lessons the same notebook is on the notebook pages, for both people.
      await rig.student.goto('/app/notebooks');
      await expect(rig.student.getByTestId('notebook-card')).toContainText('Ada Admin');
      // On a wide screen the latest notebook is already open beside the list.
      await expect(rig.student.getByTestId('notebook')).toContainText('la mesa means the table');
      await rig.student.getByTestId('notebook-card').click();
      await expect(rig.student).toHaveURL(/\/app\/notebooks\/[^/]+$/);
      await expect(rig.student.getByTestId('notebook-card')).toHaveAttribute(
        'aria-current',
        'page',
      );
      await expect(rig.student.getByTestId('notebook')).toContainText('la mesa means the table');
      await noAxeViolations(rig.student);
      await rig.teacher.goto('/teach/students');
      await expect(rig.teacher.getByTestId('student-card')).toContainText('Ela Student');
      await rig.teacher.getByRole('link', { name: 'Open notebook' }).click();
      await expect(rig.teacher.getByTestId('notebook')).toContainText('Learn the days of the week');
      await expect(rig.teacher.getByTestId('learning-profile')).toBeVisible();
      await noAxeViolations(rig.teacher);

      // A second lesson of the pair opens the same notebook, and its notes are separate.
      const second = (await convexRun('devTools:createTestLesson', {
        teacherClerkId: process.env['E2E_ADMIN_ID'],
        studentClerkId: process.env['E2E_STUDENT_ID'],
        startsInMin: -1,
        durationMin: 25,
      })) as string;
      await rig.student.goto(`/lesson/${second}`);
      await rig.student.getByTestId('join-lesson').click();
      await rig.student.getByTestId('tab-notebook').click();
      await expect(rig.student.getByTestId('notebook')).toContainText('la mesa means the table');
      await rig.student.getByTestId('tab-notes').click();
      await expect(notes(rig.student)).not.toContainText('Greetings and numbers.');
      await rig.student.goto('about:blank');

      // After the lesson: the notes (still editable) and the saved chat with the message.
      await convexRun('devTools:shiftTestLesson', {
        lessonId: rig.lessonId,
        startsInMin: -40,
        status: 'awaiting_confirmation',
      });
      await rig.teacher.goto(`/studio/${rig.lessonId}`);
      const record = rig.teacher.getByTestId('lesson-record');
      await expect(record).toBeVisible();
      await expect(record.getByTestId('lesson-notes')).toContainText('Greetings and numbers.');
      await expect(record.getByTestId('saved-chat')).toContainText('la mesa means the table');
      await expect(record.getByTestId('notes-text')).toHaveAttribute('aria-readonly', 'false');
      await noAxeViolations(rig.teacher);
    } finally {
      await closeRig(rig);
    }
  });

  test('the notes are read-only 24 hours after the lesson, and a notebook needs a lesson', async ({
    browser,
    baseURL,
  }) => {
    const rig = await openRig(browser, baseURL!, { startsInMin: -2000, durationMin: 25 });
    try {
      await convexRun('devTools:shiftTestLesson', {
        lessonId: rig.lessonId,
        startsInMin: -1600,
        status: 'completed',
      });
      await rig.student.goto(`/lesson/${rig.lessonId}`);
      const record = rig.student.getByTestId('lesson-record');
      await expect(record).toBeVisible();
      await expect(record.getByTestId('notes-locked')).toBeVisible();
      await expect(record.getByTestId('notes-text')).toHaveAttribute('aria-readonly', 'true');
      await expect(record.getByRole('toolbar')).toHaveCount(0);
      await expect(record.getByText('Nobody wrote in the chat.')).toBeVisible();
      await noAxeViolations(rig.student);

      // The notebook is never read-only.
      await rig.student.goto('/app/notebooks');
      await rig.student.getByTestId('notebook-card').click();
      await expect(rig.student.getByTestId('notebook').getByRole('toolbar')).toBeVisible();

      // Not a notebook of this pair: a clear message, not a crash.
      await rig.student.goto(`/app/notebooks/${rig.lessonId}`);
      await expect(rig.student.getByTestId('notebook-unavailable')).toBeVisible();
    } finally {
      await closeRig(rig);
    }
  });
});
