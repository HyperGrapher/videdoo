import { deflateSync } from 'node:zlib';
import type { Locator, Page } from '@playwright/test';
import { noAxeViolations } from './support/axe';
import {
  closeRig,
  expectConnected,
  expectFramesFlowing,
  joinBoth,
  number,
  openRig,
  type Rig,
} from './support/call-rig';
import { authTest as test, expect } from './support/fixtures';

/** A three-page PDF, each page a different colour, made here so the test needs no file. */
function threePagePdf(): Buffer {
  const colors = ['1 0 0', '0 0.6 0', '0 0 1'];
  const objects: string[] = [];
  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  objects.push('<< /Type /Pages /Kids [3 0 R 5 0 R 7 0 R] /Count 3 >>');
  colors.forEach((color, index) => {
    const content = `${color} rg 0 0 400 225 re f`;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 225] /Contents ${4 + index * 2} 0 R /Resources << >> >>`,
    );
    objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  });
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(body.length);
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) body += `${String(offset).padStart(10, '0')} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(body, 'latin1');
}

/** A PNG of one colour, built here (zlib and a CRC) so the test needs no file. */
function solidPng(width: number, height: number, [r, g, b]: [number, number, number]): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (bytes: Buffer) => {
    let c = 0xffffffff;
    for (const byte of bytes) c = crcTable[(c ^ byte) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array(width).fill([r, g, b]).flat())]);
  const raw = Buffer.concat(Array(height).fill(row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * The bucket has no CORS rules in the container (docs/progress/M3.md), so the page's calls to R2
 * are answered here: a PUT is accepted, a GET returns the PDF.
 */
async function mockR2(page: Page, file: Buffer, contentType = 'application/pdf') {
  await page.route(/\.r2\.cloudflarestorage\.com\//, (route) => {
    const request = route.request();
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET,PUT,HEAD,OPTIONS',
      'access-control-allow-headers': '*',
    };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (request.method() === 'GET') {
      return route.fulfill({
        status: 200,
        headers: { ...cors, 'content-type': contentType },
        body: file,
      });
    }
    return route.fulfill({ status: 200, headers: cors, body: '' });
  });
}

const slide = (page: Page) => page.getByTestId('student-slide');

/** Counts the pixels of the student's slide that pass `test` (a function of r, g, b). */
async function slidePixels(canvas: Locator, kind: 'inked' | 'blue' | 'red' | 'green') {
  return canvas.evaluate((element: HTMLCanvasElement, which) => {
    const context = element.getContext('2d')!;
    const { data } = context.getImageData(0, 0, element.width, element.height);
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
      const hit =
        which === 'blue'
          ? b > 180 && r < 100 && g < 140
          : which === 'red'
            ? r > 180 && g < 80 && b < 80
            : which === 'green'
              ? g > 120 && r < 60 && b < 60
              : r < 235 || g < 235 || b < 235;
      if (hit) count += 1;
    }
    return count;
  }, kind);
}

/** The pixels of the student's incoming video that are blue (the student's ink colour). */
async function videoBlue(page: Page) {
  return page.getByTestId('remote-video').evaluate((video: HTMLVideoElement) => {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    const context = canvas.getContext('2d')!;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 2]! > 160 && data[i]! < 90 && data[i + 1]! < 130) count += 1;
    }
    return count;
  });
}

/** Drags a line across the middle of a canvas-like element. */
async function drawLine(page: Page, target: Locator, from = [0.3, 0.45], to = [0.7, 0.55]) {
  // Clicking a button below the picture (undo) scrolls the page; bring the picture back first.
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!;
  const at = (point: number[]) => [box.x + box.width * point[0]!, box.y + box.height * point[1]!];
  const [x0, y0] = at(from);
  const [x1, y1] = at(to);
  await page.mouse.move(x0!, y0!);
  await page.mouse.down();
  await page.mouse.move(x1!, y1!, { steps: 12 });
  await page.mouse.up();
}

async function startLesson(browser: Parameters<typeof openRig>[0], baseURL: string) {
  const rig = await openRig(browser, baseURL);
  await joinBoth(rig);
  await expectConnected(rig.teacher);
  await expectConnected(rig.student);
  return rig;
}

const programInk = (rig: Rig) => number(rig.teacher, 'Ink in the program feed');

test.describe('studio and room', () => {
  test.setTimeout(180_000);

  test('the program feed reaches the student and the layout presets switch it', async ({
    browser,
    baseURL,
  }) => {
    const rig = await startLesson(browser, baseURL!);
    try {
      await expectFramesFlowing(rig.student);
      await expect.poll(() => number(rig.teacher, 'Program feed frames')).toBeGreaterThan(10);

      // A board on show is the main picture; leaving that layout hides the slide view again.
      await rig.teacher.getByTestId('tab-slides').click();
      await rig.teacher.getByTestId('open-board-blank').click();
      await expect(slide(rig.student)).toBeVisible();
      await rig.teacher.getByTestId('layout-face_only').click();
      await expect(slide(rig.student)).toBeHidden();
      await rig.teacher.getByTestId('layout-face_only').focus();
      await rig.teacher.keyboard.press('1');
      await expect(rig.teacher.getByTestId('layout-slides_face')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await expect(slide(rig.student)).toBeVisible();
      await rig.teacher.getByTestId('layout-side_by_side').click();
      await expect(slide(rig.student)).toBeVisible();
      await rig.teacher.getByTestId('layout-screen_only').click();
      await expect(slide(rig.student)).toBeHidden();
      // The program feed keeps flowing through every change.
      await expectFramesFlowing(rig.student);
    } finally {
      await closeRig(rig);
    }
  });

  test('the slide page follows the teacher and the teacher’s ink reaches the student', async ({
    browser,
    baseURL,
  }) => {
    const rig = await startLesson(browser, baseURL!);
    try {
      await rig.teacher.getByTestId('open-board-blank').click();
      await expect(slide(rig.student)).toHaveAttribute('aria-label', 'Page 1 of 1');
      await rig.teacher.getByTestId('new-page').click();
      await expect(slide(rig.student)).toHaveAttribute('aria-label', 'Page 2 of 2');
      await rig.teacher.getByTestId('slide-prev').click();
      await expect(slide(rig.student)).toHaveAttribute('aria-label', 'Page 1 of 2');
      await rig.teacher.keyboard.press('ArrowRight');
      await expect(slide(rig.student)).toHaveAttribute('aria-label', 'Page 2 of 2');
      await rig.teacher.keyboard.press('ArrowLeft');
      await expect(slide(rig.student)).toHaveAttribute('aria-label', 'Page 1 of 2');

      // The teacher draws on the program picture; the stroke is on the student's slide and in the feed.
      expect(await slidePixels(slide(rig.student), 'inked')).toBe(0);
      await drawLine(rig.teacher, rig.teacher.getByTestId('program-canvas'));
      await expect.poll(() => slidePixels(slide(rig.student), 'red')).toBeGreaterThan(100);
      await expect.poll(() => programInk(rig)).toBe(1);

      // Undo takes it off both; ink stays on its own page.
      await rig.teacher.getByTestId('ink-undo').click();
      await expect.poll(() => slidePixels(slide(rig.student), 'inked')).toBe(0);
      await drawLine(rig.teacher, rig.teacher.getByTestId('program-canvas'));
      await expect.poll(() => slidePixels(slide(rig.student), 'red')).toBeGreaterThan(100);
      await rig.teacher.getByTestId('slide-next').click();
      await expect(slide(rig.student)).toHaveAttribute('aria-label', 'Page 2 of 2');
      expect(await slidePixels(slide(rig.student), 'inked')).toBe(0);
      await rig.teacher.getByTestId('slide-prev').click();
      await expect.poll(() => slidePixels(slide(rig.student), 'red')).toBeGreaterThan(100);
      await rig.teacher.getByTestId('clear-page').click();
      await expect.poll(() => slidePixels(slide(rig.student), 'inked')).toBe(0);
    } finally {
      await closeRig(rig);
    }
  });

  test('the student draws only while the teacher allows it, and the ink goes into the program feed', async ({
    browser,
    baseURL,
  }) => {
    const rig = await startLesson(browser, baseURL!);
    try {
      await rig.teacher.getByTestId('open-board-blank').click();
      await expect(slide(rig.student)).toBeVisible();
      await expect(rig.student.getByTestId('pen-allowed')).toBeHidden();

      await rig.teacher.getByTestId('student-pen-switch').click();
      await expect(rig.student.getByTestId('pen-allowed')).toBeVisible();
      expect(await programInk(rig)).toBe(0);
      const before = await videoBlue(rig.student);
      await drawLine(rig.student, slide(rig.student), [0.1, 0.3], [0.9, 0.35]);
      await drawLine(rig.student, slide(rig.student), [0.1, 0.5], [0.9, 0.55]);
      await expect.poll(() => slidePixels(slide(rig.student), 'blue')).toBeGreaterThan(100);
      // The studio accepted both strokes and drew them into the picture it sends.
      await expect.poll(() => programInk(rig)).toBe(2);
      await expect
        .poll(() => videoBlue(rig.student), { timeout: 20_000 })
        .toBeGreaterThan(before + 200);

      // The student's undo, then the teacher clears what is left.
      await rig.student.getByTestId('ink-undo').click();
      await expect.poll(() => programInk(rig)).toBe(1);
      await rig.teacher.getByTestId('clear-student-ink').click();
      await expect.poll(() => programInk(rig)).toBe(0);
      await expect.poll(() => slidePixels(slide(rig.student), 'inked')).toBe(0);

      // Switching it off takes the pen away.
      await rig.teacher.keyboard.press('p');
      await expect(rig.student.getByTestId('pen-allowed')).toBeHidden();
      await expect(rig.teacher.getByTestId('student-pen-state')).toContainText('cannot draw');
    } finally {
      await closeRig(rig);
    }
  });

  test('a phone gets no pen, and the teacher’s ink still shows', async ({ browser, baseURL }) => {
    const rig = await startLesson(browser, baseURL!);
    try {
      await rig.student.setViewportSize({ width: 390, height: 800 });
      await rig.teacher.getByTestId('open-board-blank').click();
      await rig.teacher.getByTestId('student-pen-switch').click();
      await expect(slide(rig.student)).toBeVisible();
      await expect(rig.student.getByTestId('pen-allowed')).toBeHidden();
      await rig.student.setViewportSize({ width: 1280, height: 800 });
      await expect(rig.student.getByTestId('pen-allowed')).toBeVisible();
    } finally {
      await closeRig(rig);
    }
  });

  test('slides, strokes and chat keep working while audio only is on', async ({
    browser,
    baseURL,
  }) => {
    const rig = await startLesson(browser, baseURL!);
    try {
      await rig.student.getByTestId('audio-only').click();
      await expect(rig.student.getByTestId('audio-only-note')).toBeVisible();
      await rig.teacher.getByTestId('open-board-lined').click();
      await rig.teacher.getByTestId('new-page').click();
      await expect(slide(rig.student)).toHaveAttribute('aria-label', 'Page 2 of 2');
      const lines = await slidePixels(slide(rig.student), 'inked');
      await drawLine(rig.teacher, rig.teacher.getByTestId('program-canvas'));
      await expect.poll(() => slidePixels(slide(rig.student), 'red')).toBeGreaterThan(100);
      expect(lines).toBeGreaterThan(0);

      await rig.teacher.getByTestId('tab-chat').click();
      await rig.teacher.getByTestId('chat-input').fill('still here?');
      await rig.teacher.getByTestId('chat-send').click();
      await rig.student.getByTestId('tab-chat').click();
      await expect(rig.student.getByTestId('chat-message').last()).toContainText('still here?');
    } finally {
      await closeRig(rig);
    }
  });

  test('lesson chat: both sides, links stay, contact details go, and it survives a reload', async ({
    browser,
    baseURL,
  }) => {
    const rig = await startLesson(browser, baseURL!);
    const link = `${baseURL}/teachers`;
    try {
      // The student's panel opens on the notes; the chat is one tab over.
      await rig.student.getByTestId('tab-chat').click();
      await rig.teacher.getByTestId('tab-chat').click();
      await rig.teacher.getByTestId('chat-input').fill(`Open ${link} please`);
      await rig.teacher.getByTestId('chat-send').click();
      await expect(rig.student.getByTestId('chat-message').last()).toContainText(link);
      await expect(
        rig.student.getByTestId('chat-message').last().getByRole('link'),
      ).toHaveAttribute('href', link);
      // Links to other sites are contact details like any other and are removed.
      await rig.teacher.getByTestId('chat-input').fill('Or https://example.org/other');
      await rig.teacher.getByTestId('chat-send').click();
      await expect(rig.student.getByTestId('chat-message').last()).not.toContainText('example.org');

      await rig.student.getByTestId('chat-input').fill('thanks, write me at jane@example.com');
      await rig.student.getByTestId('chat-send').click();
      await expect(rig.student.getByTestId('chat-blocked')).toBeVisible();
      await expect(rig.teacher.getByTestId('chat-message').last()).toContainText('thanks');
      await expect(rig.teacher.getByTestId('chat-message').last()).not.toContainText(
        'jane@example.com',
      );

      // Reload the student: after joining again the whole chat is back.
      await rig.student.reload();
      await expect(rig.student.getByTestId('join-lesson')).toBeEnabled({ timeout: 20_000 });
      await rig.student.getByTestId('join-lesson').click();
      await rig.student.getByTestId('tab-chat').click();
      await expect(rig.student.getByTestId('chat-message')).toHaveCount(3, { timeout: 20_000 });
      await expect(rig.student.getByTestId('chat-message').first()).toContainText('Open');
    } finally {
      await closeRig(rig);
    }
  });

  test('a PDF goes into the library, opens for both sides and a rejoin brings the student back to the page', async ({
    browser,
    baseURL,
  }) => {
    const rig = await startLesson(browser, baseURL!);
    try {
      const pdf = threePagePdf();
      await mockR2(rig.teacher, pdf);
      await mockR2(rig.student, pdf);
      await rig.teacher.getByTestId('slides-file').setInputFiles({
        name: 'colours.pdf',
        mimeType: 'application/pdf',
        buffer: pdf,
      });
      const row = rig.teacher.getByTestId('slide-library').getByText('colours');
      await expect(row).toBeVisible({ timeout: 20_000 });
      await rig.teacher.getByTestId('open-deck').click();
      await expect(slide(rig.student)).toHaveAttribute('aria-label', 'Page 1 of 3', {
        timeout: 20_000,
      });
      // Page one is red.
      await expect.poll(() => slidePixels(slide(rig.student), 'red')).toBeGreaterThan(1000);
      await rig.teacher.getByTestId('slide-next').click();
      await expect(slide(rig.student)).toHaveAttribute('aria-label', 'Page 2 of 3');
      await expect.poll(() => slidePixels(slide(rig.student), 'green')).toBeGreaterThan(1000);

      // The student reloads and joins again: the deck and page come back from the studio.
      await drawLine(rig.teacher, rig.teacher.getByTestId('program-canvas'));
      await rig.student.reload();
      await mockR2(rig.student, pdf);
      await expect(rig.student.getByTestId('join-lesson')).toBeEnabled({ timeout: 20_000 });
      await rig.student.getByTestId('join-lesson').click();
      await expect(slide(rig.student)).toHaveAttribute('aria-label', 'Page 2 of 3', {
        timeout: 30_000,
      });
      await expect.poll(() => slidePixels(slide(rig.student), 'green')).toBeGreaterThan(1000);
    } finally {
      await closeRig(rig);
    }
  });

  test('an image goes into the library and opens as a one-page deck, with the pen on it', async ({
    browser,
    baseURL,
  }) => {
    const rig = await startLesson(browser, baseURL!);
    try {
      const png = solidPng(320, 180, [0, 160, 0]);
      await mockR2(rig.teacher, png, 'image/png');
      await mockR2(rig.student, png, 'image/png');
      await rig.teacher.getByTestId('slides-file').setInputFiles({
        name: 'worksheet.png',
        mimeType: 'image/png',
        buffer: png,
      });
      await expect(rig.teacher.getByTestId('slide-library').getByText('worksheet')).toBeVisible({
        timeout: 20_000,
      });
      await rig.teacher.getByTestId('open-deck').click();
      await expect(slide(rig.student)).toHaveAttribute('aria-label', 'Page 1 of 1', {
        timeout: 20_000,
      });
      await expect.poll(() => slidePixels(slide(rig.student), 'green')).toBeGreaterThan(1000);
      // A file of the wrong type is refused before it leaves the browser.
      await rig.teacher.getByTestId('slides-file').setInputFiles({
        name: 'notes.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('hello'),
      });
      await expect(rig.teacher.getByTestId('slides-error')).toBeVisible();
      // The student can write on the image when the teacher allows it.
      await rig.teacher.getByTestId('student-pen-switch').click();
      await drawLine(rig.student, slide(rig.student), [0.1, 0.4], [0.9, 0.45]);
      await expect.poll(() => slidePixels(slide(rig.student), 'blue')).toBeGreaterThan(100);
      await expect.poll(() => programInk(rig)).toBe(1);
    } finally {
      await closeRig(rig);
    }
  });

  test('a second camera and its picture settings change the feed without stopping it', async ({
    browser,
    baseURL,
  }) => {
    const rig = await startLesson(browser, baseURL!);
    try {
      await rig.teacher.getByTestId('toggle-camera2').click();
      await expect(rig.teacher.getByTestId('toggle-camera2')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await rig.teacher.getByTestId('layout-notebook_face').click();
      await rig.teacher.getByText('Camera settings').click();
      await rig.teacher.getByTestId('camera2-crop').click();
      await rig.teacher.getByTestId('camera2-rotate').click();
      await rig.teacher.getByTestId('camera2-contrast').fill('1.6');
      await rig.teacher.getByTestId('camera-crop').click();
      await expectFramesFlowing(rig.student);
      const frames = await number(rig.teacher, 'Program feed frames');
      await expect
        .poll(() => number(rig.teacher, 'Program feed frames'))
        .toBeGreaterThan(frames + 10);
      await rig.teacher.getByTestId('toggle-camera2').click();
      await expect(rig.teacher.getByTestId('camera2-crop')).toHaveCount(0);
      await expectFramesFlowing(rig.student);
    } finally {
      await closeRig(rig);
    }
  });

  test('sharing the screen takes the pen away', async ({ browser, baseURL }) => {
    const rig = await startLesson(browser, baseURL!);
    try {
      await rig.teacher.getByTestId('open-board-blank').click();
      await rig.teacher.getByTestId('student-pen-switch').click();
      await expect(rig.student.getByTestId('pen-allowed')).toBeVisible();
      await rig.teacher.getByTestId('share-screen').click();
      await expect(rig.teacher.getByTestId('student-pen-state')).toContainText('screen is shared', {
        timeout: 15_000,
      });
      await expect(rig.student.getByTestId('pen-allowed')).toBeHidden();
      await expect(slide(rig.student)).toBeHidden();
      await rig.teacher.getByTestId('share-screen').click();
      await expect(rig.teacher.getByTestId('student-pen-state')).not.toContainText(
        'screen is shared',
      );
    } finally {
      await closeRig(rig);
    }
  });

  test('the studio and the room have no accessibility violations with a slide open', async ({
    browser,
    baseURL,
  }) => {
    const rig = await startLesson(browser, baseURL!);
    try {
      await rig.teacher.getByTestId('open-board-squared').click();
      await rig.teacher.getByTestId('student-pen-switch').click();
      await expect(rig.student.getByTestId('pen-allowed')).toBeVisible();
      await rig.teacher.getByTestId('tab-chat').click();
      await rig.teacher.getByTestId('chat-input').fill('hello');
      await rig.teacher.getByTestId('chat-send').click();
      await rig.student.getByTestId('tab-chat').click();
      await expect(rig.student.getByTestId('chat-message')).toHaveCount(1);
      await expectFramesFlowing(rig.student);
      for (const scheme of ['light', 'dark'] as const) {
        await rig.teacher.emulateMedia({ colorScheme: scheme });
        await rig.student.emulateMedia({ colorScheme: scheme });
        await noAxeViolations(rig.teacher);
        await noAxeViolations(rig.student);
        await rig.teacher.getByTestId('tab-slides').click();
        await noAxeViolations(rig.teacher);
        await rig.teacher.getByTestId('tab-chat').click();
      }
    } finally {
      await closeRig(rig);
    }
  });
});
