// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { render, settle } from '../test/render';
import { AnimatedNumber } from './animated-number';
import { FadeIn } from './fade-in';
import { Presence, PresenceItem } from './presence';
import { STAGGER_LIMIT, Stagger, StaggerItem, staggerDelay } from './stagger';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('motion wrappers', () => {
  it('AnimatedNumber gives screen readers the formatted value once', async () => {
    const { container, rerender } = await render(
      <AnimatedNumber value={42} format={(n) => `${n} credits`} />,
    );
    const readable = () => container.querySelector('.sr-only')?.textContent;
    expect(readable()).toBe('42 credits');
    expect(container.querySelector('[aria-hidden=true]')?.textContent).toBe('42 credits');
    await rerender(<AnimatedNumber value={40} format={(n) => `${n} credits`} />);
    expect(readable()).toBe('40 credits');
  });

  it('staggers only the first 8 items, 30 ms apart', () => {
    expect(staggerDelay(0)).toBe(0);
    expect(staggerDelay(3)).toBeCloseTo(0.09);
    expect(staggerDelay(STAGGER_LIMIT - 1)).toBeCloseTo(0.21);
    expect(staggerDelay(STAGGER_LIMIT)).toBeNull();
  });

  it('Stagger renders its items in the given element', async () => {
    const { container } = await render(
      <Stagger as="ul" aria-label="Lessons">
        {['a', 'b', 'c'].map((id) => (
          <StaggerItem key={id} as="li">
            {id}
          </StaggerItem>
        ))}
      </Stagger>,
    );
    const list = container.querySelector('ul[aria-label=Lessons]');
    expect(list?.querySelectorAll('li')).toHaveLength(3);
  });

  it('FadeIn and Presence render their content', async () => {
    const { container, rerender } = await render(
      <>
        <FadeIn>Hello</FadeIn>
        <Presence>
          <PresenceItem key="row">Row</PresenceItem>
        </Presence>
      </>,
    );
    expect(container.textContent).toContain('Hello');
    expect(container.textContent).toContain('Row');
    await rerender(
      <>
        <FadeIn>Hello</FadeIn>
        <Presence>{null}</Presence>
      </>,
    );
    await settle(400);
    expect(container.textContent).not.toContain('Row');
  });
});
