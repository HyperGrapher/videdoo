import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';

export interface FocusStop {
  tag: string;
  role: string | null;
  name: string;
  /** An outline or a ring (box-shadow) shows where the focus is. */
  indicator: boolean;
  visible: boolean;
  /** A stable description for failure messages. */
  where: string;
}

/**
 * Presses Tab from the top of the page until focus comes back to where it started or leaves the
 * page (the browser's own controls), and returns every element that had focus. This is the
 * keyboard-only walk-through of decision G6: each stop must be on screen, have a name, and show
 * where the focus is, and the walk must end (no keyboard trap).
 */
export async function tabThrough(page: Page, maxTabs = 120): Promise<FocusStop[]> {
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo(0, 0);
  });
  const stops: FocusStop[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < maxTabs; i += 1) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body || el === document.documentElement) return null;
      const text = (node: Element | null | undefined) => node?.textContent?.trim() ?? '';
      const labelledBy = el
        .getAttribute('aria-labelledby')
        ?.split(/\s+/)
        .map((id) => text(document.getElementById(id)))
        .join(' ')
        .trim();
      const labels = (el as HTMLInputElement).labels;
      const name =
        el.getAttribute('aria-label') ||
        labelledBy ||
        (labels && labels.length > 0 ? text(labels[0]) : '') ||
        el.innerText?.trim() ||
        el.getAttribute('title') ||
        el.querySelector('img[alt]')?.getAttribute('alt') ||
        el.getAttribute('placeholder') ||
        '';
      const style = getComputedStyle(el);
      const outline = style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) > 0;
      const ring = style.boxShadow !== 'none' && style.boxShadow !== '';
      // A "stretched link" shows the focus on its card (`focus-within:ring`): compare how the
      // element and its three nearest parents look with and without the focus.
      const chain = [
        el,
        el.parentElement,
        el.parentElement?.parentElement,
        el.parentElement?.parentElement?.parentElement,
      ].filter((node): node is HTMLElement => node !== null && node !== undefined);
      const look = (node: HTMLElement) => {
        const s = getComputedStyle(node);
        return [s.outlineStyle, s.outlineWidth, s.outlineColor, s.boxShadow, s.borderColor].join(
          '|',
        );
      };
      const focused = chain.map(look);
      el.blur();
      const unfocused = chain.map(look);
      el.focus({ focusVisible: true } as FocusOptions);
      const parentShows = focused.some((value, index) => value !== unfocused[index]);
      const rect = el.getBoundingClientRect();
      const visible =
        rect.width > 0 &&
        rect.height > 0 &&
        style.visibility !== 'hidden' &&
        rect.bottom > 0 &&
        rect.top < innerHeight;
      const id = el.id ? `#${el.id}` : '';
      const testId = el.getAttribute('data-testid');
      return {
        tag: el.tagName.toLowerCase(),
        role: el.getAttribute('role'),
        name,
        indicator: outline || ring || parentShows,
        visible,
        where: `${el.tagName.toLowerCase()}${id}${testId ? `[data-testid=${testId}]` : ''} "${name.slice(0, 40)}"`,
      };
    });
    if (!stop) break;
    const key = `${stop.where}#${stops.filter((s) => s.where === stop.where).length}`;
    // Back on the first stop: the walk went all the way round.
    if (stops.length > 0 && stop.where === stops[0]!.where && seen.has(stop.where)) break;
    seen.add(stop.where);
    void key;
    stops.push(stop);
  }
  return stops;
}

/** Fails with a readable list of what is wrong with the walk. */
export function expectGoodWalk(
  stops: FocusStop[],
  options: { min?: number; skipLink?: boolean } = {},
) {
  expect(stops.length, 'focusable elements').toBeGreaterThanOrEqual(options.min ?? 3);
  const problems: string[] = [];
  for (const stop of stops) {
    if (!stop.visible) problems.push(`not on screen: ${stop.where}`);
    if (!stop.indicator) problems.push(`no focus indicator: ${stop.where}`);
    if (stop.name === '') problems.push(`no name: ${stop.where}`);
  }
  expect(problems, problems.join('\n')).toEqual([]);
  if (options.skipLink) expect(stops[0]!.where).toContain('Skip to content');
}
