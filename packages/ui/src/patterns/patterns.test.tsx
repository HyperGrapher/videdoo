// @vitest-environment jsdom
import { createI18n } from '@videdoo/i18n';
import { InboxIcon } from 'lucide-react';
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { click, press, render, settle } from '../test/render';
import {
  AvatarStack,
  ConfirmDialog,
  CountdownChip,
  EmptyState,
  ErrorState,
  FilterChips,
  Loadable,
  MoneyText,
  PageHeader,
  ProgressBar,
  RatingInput,
  RatingStars,
  SectionCard,
  SegmentedControl,
  StatTile,
  StatusBadge,
  Stepper,
  TimeInZones,
  countdownAnnouncement,
  countdownTone,
  formatRemaining,
  starFill,
} from './index';

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
});

const MIN = 60_000;
const t = createI18n('en').t;

describe('countdown', () => {
  it('is neutral from 1 hour, warning under 1 hour, destructive under 10 minutes', () => {
    expect(countdownTone(2 * 60 * MIN)).toBe('neutral');
    expect(countdownTone(60 * MIN)).toBe('neutral');
    expect(countdownTone(60 * MIN - 1)).toBe('warning');
    expect(countdownTone(10 * MIN)).toBe('warning');
    expect(countdownTone(10 * MIN - 1)).toBe('danger');
    expect(countdownTone(0)).toBe('danger');
  });

  it('formats the time left and rounds minutes up', () => {
    expect(formatRemaining(3 * 24 * 60 * MIN, t)).toBe('3 days');
    expect(formatRemaining(200 * MIN, t)).toBe('3 h 20 min');
    expect(formatRemaining(11 * MIN + 1, t)).toBe('12 min');
    expect(formatRemaining(45_000, t)).toBe('45 s');
    expect(formatRemaining(0, t)).toBe('Time is up');
  });

  it('announces only at 5 minutes and 1 minute', () => {
    expect(countdownAnnouncement(6 * MIN, t)).toBe('');
    expect(countdownAnnouncement(5 * MIN, t)).toBe('5 minutes left');
    expect(countdownAnnouncement(2 * MIN, t)).toBe('5 minutes left');
    expect(countdownAnnouncement(MIN, t)).toBe('1 minute left');
    expect(countdownAnnouncement(0, t)).toBe('');
  });

  it('CountdownChip shows the time and its tone, and speaks in a polite region', async () => {
    const now = Date.UTC(2026, 11, 15, 12);
    const { container } = await render(<CountdownChip until={now + 4 * MIN} now={now} announce />);
    const chip = container.querySelector('[data-slot=countdown-chip]');
    expect(chip?.getAttribute('data-tone')).toBe('danger');
    expect(chip?.textContent).toContain('4 min left');
    expect(container.querySelector('output[aria-live=polite]')?.textContent).toBe('5 minutes left');
  });
});

describe('rating stars', () => {
  it('fills whole and half stars', () => {
    expect([1, 2, 3, 4, 5].map((star) => starFill(3.5, star))).toEqual([1, 1, 1, 0.5, 0]);
    expect(starFill(4.2, 5)).toBe(0);
    expect(starFill(4.8, 5)).toBe(1);
  });

  it('reads a rating as "4.5 out of 5"', async () => {
    const { container } = await render(<RatingStars value={4.5} />);
    expect(container.querySelector('.sr-only')?.textContent).toBe('4.5 out of 5');
  });

  it('input is a named radio group that arrow keys change', async () => {
    const onValueChange = vi.fn();
    const { container } = await render(<RatingInput value={3} onValueChange={onValueChange} />);
    const group = container.querySelector('[role=radiogroup]');
    expect(group?.getAttribute('aria-label')).toBe('Rating');
    const radios = container.querySelectorAll('[role=radio]');
    expect(radios).toHaveLength(5);
    expect(radios[2]?.getAttribute('aria-label')).toBe('3 stars');
    expect(radios[2]?.getAttribute('aria-checked')).toBe('true');
    await act(async () => (radios[2] as HTMLElement).focus());
    await press(radios[2]!, 'ArrowRight');
    expect(onValueChange).toHaveBeenLastCalledWith(4);
    await click(radios[0]!);
    expect(onValueChange).toHaveBeenLastCalledWith(1);
  });
});

describe('confirm dialog', () => {
  function Harness({ open, tone }: { open: boolean; tone: 'destructive' | 'brand' }) {
    return (
      <>
        <button type="button">Trigger</button>
        <ConfirmDialog
          open={open}
          onOpenChange={() => undefined}
          tone={tone}
          title="Cancel the lesson?"
          description="The student gets the credits back."
          confirmLabel="Cancel lesson"
          onConfirm={() => undefined}
        />
      </>
    );
  }

  it('starts on Cancel for a destructive action and gives focus back when it closes', async () => {
    const { container, rerender } = await render(<Harness open={false} tone="destructive" />);
    const trigger = container.querySelector('button')!;
    await act(async () => trigger.focus());
    await rerender(<Harness open tone="destructive" />);
    await settle(50);
    const dialog = document.querySelector('[role=alertdialog]');
    expect(dialog?.getAttribute('aria-labelledby')).toBeTruthy();
    expect(document.getElementById(dialog!.getAttribute('aria-labelledby')!)?.textContent).toBe(
      'Cancel the lesson?',
    );
    expect(document.activeElement?.textContent).toBe('Cancel');
    await rerender(<Harness open={false} tone="destructive" />);
    await settle(50);
    expect(document.activeElement).toBe(trigger);
  });

  it('starts on the main button for a money action, waits while it runs, then closes', async () => {
    let finish: () => void = () => undefined;
    const onOpenChange = vi.fn();
    await render(
      <ConfirmDialog
        open
        onOpenChange={onOpenChange}
        tone="brand"
        title="Pay 20 credits?"
        confirmLabel="Pay"
        onConfirm={() => new Promise<void>((resolve) => (finish = resolve))}
      />,
    );
    await settle(50);
    const pay = document.activeElement as HTMLButtonElement;
    expect(pay.textContent).toBe('Pay');
    await click(pay);
    expect(pay.textContent).toBe('Working…');
    expect(pay.disabled).toBe(true);
    await act(async () => finish());
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe('names, roles and text', () => {
  it('PageHeader is the h1; SectionCard is a section named by its title', async () => {
    const { container } = await render(
      <>
        <PageHeader title="Lessons" subtitle="3 upcoming" />
        <SectionCard title="Next up" action={<a href="/x">See all</a>}>
          body
        </SectionCard>
      </>,
    );
    expect(container.querySelector('h1')?.textContent).toBe('Lessons');
    const section = container.querySelector('section')!;
    const heading = document.getElementById(section.getAttribute('aria-labelledby')!);
    expect(heading?.tagName).toBe('H2');
    expect(heading?.textContent).toBe('Next up');
  });

  it('EmptyState and ErrorState: page size is the h1, Retry calls back', async () => {
    const onRetry = vi.fn();
    const { container } = await render(
      <>
        <EmptyState icon={InboxIcon} title="No lessons yet" body="Book one." />
        <ErrorState size="page" title="Something went wrong" onRetry={onRetry} />
      </>,
    );
    expect(container.querySelector('[data-slot=empty-state] h3')?.textContent).toBe(
      'No lessons yet',
    );
    expect(container.querySelector('[data-slot=error-state] h1')?.textContent).toBe(
      'Something went wrong',
    );
    await click(container.querySelector('[data-slot=error-state] button'));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('StatusBadge labels and tones a status', async () => {
    const { container } = await render(
      <>
        <StatusBadge kind="lesson" status="confirmed" />
        <StatusBadge kind="lesson" status="live" />
      </>,
    );
    const [confirmed, live] = container.querySelectorAll('[data-slot=status-badge]');
    expect(confirmed?.textContent).toBe('Confirmed');
    expect(confirmed?.getAttribute('data-tone')).toBe('brand');
    expect(live?.getAttribute('data-tone')).toBe('live');
  });

  it('MoneyText shows credits and the approximation in the display currency', async () => {
    const { container } = await render(<MoneyText cents={4200} currency="TRY" />);
    expect(container.textContent).toBe('42 credits · ≈ ₺2,100');
    const tr = await render(<MoneyText cents={-150} />, { language: 'tr' });
    expect(tr.container.textContent).toBe('-1,50 kredi');
  });

  it('TimeInZones shows both clocks, and one when they match', async () => {
    const at = Date.UTC(2026, 11, 15, 16);
    const { container } = await render(
      <>
        <TimeInZones
          at={at}
          timeZone="Europe/Istanbul"
          other={{ name: 'Anna', timeZone: 'Europe/Berlin' }}
        />
        <TimeInZones
          at={at}
          timeZone="Europe/Istanbul"
          other={{ name: 'Ali', timeZone: 'Asia/Riyadh' }}
        />
      </>,
    );
    const [both, same] = container.querySelectorAll('time');
    expect(both?.textContent).toMatch(/^Tue, Dec 15 · 7:00\sPM your time · 5:00\sPM for Anna$/);
    expect(both?.getAttribute('dateTime')).toBe('2026-12-15T16:00:00.000Z');
    expect(same?.textContent).not.toContain('Ali');
  });

  it('AvatarStack reads the names once and shows +n', async () => {
    const people = ['Anna', 'Ben', 'Cem', 'Deniz'].map((name) => ({ name }));
    const { container } = await render(<AvatarStack people={people} />);
    expect(container.querySelector('.sr-only')?.textContent).toBe('Anna, Ben, Cem, Deniz');
    expect(container.textContent).toContain('+1');
  });

  it('Stepper marks the current step', async () => {
    const steps = ['Time', 'Details', 'Pay'].map((id) => ({ id, label: id }));
    const { container } = await render(<Stepper steps={steps} current={1} label="Booking steps" />);
    const list = container.querySelector('ol[aria-label="Booking steps"]')!;
    expect(list.querySelector('[aria-current=step]')?.textContent).toContain('Details');
    expect(list.querySelector('li')?.textContent).toContain('(done)');
    expect(container.textContent).toContain('Step 2 of 3');
  });

  it('SegmentedControl is a named group of toggle buttons', async () => {
    const onValueChange = vi.fn();
    const { container } = await render(
      <SegmentedControl
        label="View"
        value="list"
        onValueChange={onValueChange}
        options={[
          { value: 'list', label: 'List' },
          { value: 'calendar', label: 'Calendar' },
        ]}
      />,
    );
    const group = container.querySelector('[aria-label=View]')!;
    const [list, calendar] = group.querySelectorAll('button');
    expect(list?.getAttribute('aria-pressed')).toBe('true');
    expect(calendar?.getAttribute('aria-pressed')).toBe('false');
    await click(calendar!);
    expect(onValueChange).toHaveBeenCalledWith('calendar');
    await click(list!);
    expect(onValueChange).toHaveBeenCalledTimes(1);
  });

  it('FilterChips toggles chips and offers Clear once something is chosen', async () => {
    const onValueChange = vi.fn();
    const options = [
      { value: 'de', label: 'German' },
      { value: 'en', label: 'English' },
    ];
    const { container, rerender } = await render(
      <FilterChips label="Languages" options={options} value={[]} onValueChange={onValueChange} />,
    );
    expect(container.textContent).not.toContain('Clear');
    await click(container.querySelector('[aria-label=Languages] button'));
    expect(onValueChange).toHaveBeenLastCalledWith(['de']);
    await rerender(
      <FilterChips
        label="Languages"
        options={options}
        value={['de']}
        onValueChange={onValueChange}
      />,
    );
    const clear = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Clear');
    await click(clear!);
    expect(onValueChange).toHaveBeenLastCalledWith([]);
  });

  it('ProgressBar is a progressbar with the value text', async () => {
    const { container } = await render(
      <ProgressBar value={3} max={10} label="Package" valueText="3 of 10" />,
    );
    const bar = container.querySelector('[role=progressbar]')!;
    expect(bar.getAttribute('aria-valuenow')).toBe('3');
    expect(bar.getAttribute('aria-valuetext')).toBe('3 of 10');
  });

  it('StatTile shows its label and value', async () => {
    const { container } = await render(
      <StatTile label="Lessons this month" value={12} trend={{ direction: 'up', label: '+3' }} />,
    );
    expect(container.textContent).toContain('Lessons this month');
    expect(container.querySelector('[data-slot=animated-number] .sr-only')?.textContent).toBe('12');
    expect(container.textContent).toContain('Up');
  });
});

describe('loading', () => {
  it('shows the skeleton only after 150 ms (keeping its space before), then the content', async () => {
    vi.useFakeTimers();
    const view = (loading: boolean) => (
      <Loadable loading={loading} skeleton={<div data-testid="skeleton" />}>
        <p>Ready</p>
      </Loadable>
    );
    const { container, rerender } = await render(view(true));
    expect(container.querySelector('[aria-busy=true]')).not.toBeNull();
    // Laid out but invisible, so the card has its final height from the start.
    expect(container.querySelector('.invisible [data-testid=skeleton]')).not.toBeNull();
    expect(container.textContent).not.toContain('Loading');
    await act(async () => vi.advanceTimersByTime(160));
    expect(container.querySelector('.invisible [data-testid=skeleton]')).toBeNull();
    expect(container.querySelector('[data-testid=skeleton]')).not.toBeNull();
    expect(container.textContent).toContain('Loading');
    await rerender(view(false));
    expect(container.querySelector('[data-testid=skeleton]')).toBeNull();
    expect(container.textContent).toContain('Ready');
  });
});

describe('SuccessCheck', () => {
  it('is decorative: nothing for a screen reader', async () => {
    const { SuccessCheck } = await import('./success-check');
    const { container } = await render(<SuccessCheck />);
    expect(
      container.querySelector('[data-slot="success-check"]')?.getAttribute('aria-hidden'),
    ).toBe('true');
  });
});
