import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@videdoo/ui/lib/utils';
import { useReducedMotion, useSlidingIndicator } from '@videdoo/ui/motion';

export interface ProfileSection {
  id: string;
  label: string;
}

/**
 * The sticky section tabs of the profile (spec §8.3): links to the sections of the page, the one
 * in view marked `aria-current` (scroll-spy through an IntersectionObserver) and underlined with a
 * bar that moves between tabs.
 */
export function SectionTabs({ sections }: { sections: ProfileSection[] }) {
  const { t } = useTranslation('common');
  const reduce = useReducedMotion();
  const [active, setActive] = useState(sections[0]?.id ?? '');
  // Placed inside the list, so it scrolls with the tabs on narrow screens and ignores the page scroll.
  const { containerRef, indicator, measured } = useSlidingIndicator(active, {
    inset: 8,
    className: '-bottom-px rounded-full',
  });

  useEffect(() => {
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        // The first section (in page order) that is in the band under the tabs.
        const first = sections.find((section) => visible.has(section.id));
        if (first) setActive(first.id);
      },
      { rootMargin: '-120px 0px -55% 0px' },
    );
    for (const section of sections) {
      const element = document.getElementById(section.id);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [sections]);

  return (
    <nav
      aria-label={t('teachers.profile.sectionsLabel')}
      className="sticky top-14 z-20 -mx-1 border-b bg-background/95 px-1 backdrop-blur supports-backdrop-filter:bg-background/80 md:top-[60px]"
    >
      <ul
        ref={containerRef as React.RefObject<HTMLUListElement>}
        className="relative flex gap-1 overflow-x-auto [scrollbar-width:none]"
      >
        {sections.map((section) => {
          const current = section.id === active;
          return (
            <li key={section.id} data-indicator-current={current}>
              <a
                href={`#${section.id}`}
                aria-current={current ? 'location' : undefined}
                onClick={(event) => {
                  const target = document.getElementById(section.id);
                  if (!target) return;
                  event.preventDefault();
                  setActive(section.id);
                  target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
                  history.replaceState(null, '', `#${section.id}`);
                }}
                className={cn(
                  'relative inline-flex h-11 items-center rounded-md px-3 text-sm font-medium whitespace-nowrap outline-none transition-colors duration-fast focus-visible:ring-3 focus-visible:ring-ring/50',
                  current ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {section.label}
                {current && !measured ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-2 -bottom-px h-[3px] rounded-full bg-brand-emphasis"
                  />
                ) : null}
              </a>
            </li>
          );
        })}
        {indicator ? (
          <li aria-hidden="true" className="contents">
            {indicator}
          </li>
        ) : null}
      </ul>
    </nav>
  );
}
