import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';

/**
 * Waits until every finite CSS animation and transition on the page has ended. axe reads the
 * colors the browser is painting right now, so a menu that is still fading in or a button that is
 * still changing color after a theme switch reports a false color-contrast failure. A slow CI
 * machine hits this window much more often than a fast one. Endless animations (spinners) are
 * left alone.
 */
export async function settleAnimations(page: Page) {
  await page.evaluate(async () => {
    // A change made just before (a theme switch with `emulateMedia`) starts its transitions at the
    // next style recalculation, so they are not in `getAnimations()` yet. Two frames later they are.
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    for (let round = 0; round < 5; round += 1) {
      const running = document.getAnimations().filter((animation) => {
        const end = animation.effect?.getComputedTiming().endTime;
        return typeof end === 'number' && Number.isFinite(end);
      });
      if (running.length === 0) return;
      await Promise.allSettled(running.map((animation) => animation.finished));
    }
  });
}

interface AxeOptions {
  /** CSS selectors axe should skip (for third-party markup we cannot style). */
  exclude?: string[];
}

/** An open modal: our dialog, alert dialog and sheet popups (packages/ui). */
const MODAL =
  '[data-slot="dialog-content"], [data-slot="alert-dialog-content"], [data-slot="sheet-content"]';

/**
 * Fails with the rule id, selector, markup and reason of every WCAG 2.2 AA violation on the settled
 * page. While a modal dialog is open only the dialog is checked: the page behind it is inert and
 * dimmed by the scrim, which axe would otherwise report as low contrast.
 */
export async function noAxeViolations(page: Page, options: AxeOptions = {}) {
  // A pointer resting on a teacher name opens its preview card, which fades in while axe reads it.
  await page.mouse.move(0, 0);
  await settleAnimations(page);
  let builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']);
  if ((await page.locator(MODAL).count()) > 0) builder = builder.include(MODAL);
  for (const selector of options.exclude ?? []) builder = builder.exclude(selector);
  const results = await builder.analyze();
  expect(
    results.violations.map(
      (v) =>
        `${v.id}: ${v.nodes
          .map((n) => `${n.target.join(' ')} ${n.html.slice(0, 120)} ${n.any[0]?.message ?? ''}`)
          .join(' | ')}`,
    ),
  ).toEqual([]);
}
