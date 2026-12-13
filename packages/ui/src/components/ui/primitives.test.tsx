// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { Badge } from './badge';
import { buttonVariants } from './button';
import { Card } from './card';
import { Tabs, TabsList, TabsTrigger } from './tabs';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function render(node: React.ReactNode) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(node));
  return container;
}

describe('restyled primitives', () => {
  it('button has the brand and soft variants and a 44 px large size', () => {
    expect(buttonVariants({ variant: 'brand' })).toContain('bg-brand');
    expect(buttonVariants({ variant: 'soft' })).toContain('bg-brand-soft');
    expect(buttonVariants({ size: 'lg' })).toContain('h-11');
    expect(buttonVariants()).toContain('active:not-aria-[haspopup]:scale-[0.97]');
  });

  it('marks an interactive card for the hover lift', async () => {
    const container = await render(
      <>
        <Card data-testid="plain" />
        <Card data-testid="lift" interactive />
      </>,
    );
    expect(container.querySelector('[data-testid=plain]')?.hasAttribute('data-interactive')).toBe(
      false,
    );
    expect(container.querySelector('[data-testid=lift]')?.hasAttribute('data-interactive')).toBe(
      true,
    );
  });

  it('badge tones use the soft token pairs', async () => {
    const container = await render(<Badge variant="warning">Waiting</Badge>);
    expect(container.textContent).toBe('Waiting');
    expect(container.firstElementChild?.className).toContain('bg-warning-soft');
  });

  it('underline tabs render the moving indicator and keep the tab roles', async () => {
    const container = await render(
      <Tabs defaultValue="a">
        <TabsList variant="underline" aria-label="Lessons">
          <TabsTrigger value="a">Upcoming</TabsTrigger>
          <TabsTrigger value="b">Past</TabsTrigger>
        </TabsList>
      </Tabs>,
    );
    expect(container.querySelectorAll('[role=tab]')).toHaveLength(2);
    expect(container.querySelector('[data-slot=tabs-indicator]')).not.toBeNull();
    expect(container.querySelector('[role=tab][aria-selected=true]')?.textContent).toBe('Upcoming');
  });
});
