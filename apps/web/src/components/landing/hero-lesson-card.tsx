import { NotebookPenIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PersonAvatar } from '@videdoo/ui/patterns';
import { m, useReducedMotion } from '@videdoo/ui/motion';

/** Seconds before each chip appears, one after another, once (spec §10.1). */
const CHIP_DELAYS = [0.5, 0.8] as const;

/** A tile in the sample lesson: a person on a muted card with their name. */
function Tile({ name, tone }: { name: string; tone: 'teacher' | 'student' }) {
  return (
    <div
      className={
        tone === 'teacher'
          ? 'relative flex aspect-video items-center justify-center rounded-xl bg-muted'
          : 'relative flex aspect-video items-center justify-center rounded-xl bg-secondary'
      }
    >
      <PersonAvatar person={{ name }} size="lg" />
      <span className="absolute bottom-1.5 left-2 rounded-md bg-background/80 px-1.5 py-0.5 text-xs font-medium">
        {name}
      </span>
    </div>
  );
}

function Chip({
  delay,
  className,
  title,
  sub,
  icon,
}: {
  delay: number;
  className: string;
  title: string;
  sub: string;
  icon: React.ReactNode;
}) {
  const reduce = useReducedMotion();
  return (
    <m.div
      initial={reduce ? false : { opacity: 0, y: 8, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1], delay: reduce ? 0 : delay }}
      className={`absolute rounded-xl border bg-card px-3 py-2 text-sm shadow-lg ${className}`}
    >
      <div className="flex items-center gap-2 font-medium">
        {icon}
        {title}
      </div>
      <div className="text-xs text-muted-foreground">{sub}</div>
    </m.div>
  );
}

/**
 * The stylised lesson on the landing page: a board, two tiles, and two chips. Built from the
 * same avatar component as the app, with sample data. Decorative, so one label describes it.
 */
export function HeroLessonCard() {
  const { t } = useTranslation('common');
  const rows = ['Tisch', 'Lampe', 'Fenster'];
  return (
    <figure className="relative mx-auto w-full max-w-lg">
      <figcaption className="sr-only">{t('landing.demoLabel')}</figcaption>
      <div className="grid gap-3 rounded-2xl border bg-card p-3 shadow-lg sm:grid-cols-[1fr_9rem]">
        <div className="flex flex-col justify-center gap-2 rounded-xl bg-muted/60 p-5">
          <p className="text-xl font-semibold" aria-hidden="true">
            {t('landing.demoTitle')}
          </p>
          <p className="text-sm text-muted-foreground" aria-hidden="true">
            {t('landing.demoSub')}
          </p>
          <ul className="mt-2 flex flex-col gap-1.5 text-sm" aria-hidden="true">
            {rows.map((word, index) => (
              <li key={word} className="flex items-center gap-2">
                <span
                  className={
                    index === 0
                      ? 'inline-block min-w-8 rounded border-b-2 border-destructive text-center font-medium text-destructive'
                      : index === 1
                        ? 'inline-block min-w-8 rounded border-b-2 border-brand text-center font-medium text-brand-emphasis'
                        : 'inline-block min-w-8 border-b-2 border-dashed border-muted-foreground'
                  }
                >
                  {index === 0 ? 'der' : index === 1 ? 'die' : ' '}
                </span>
                {word}
              </li>
            ))}
          </ul>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-1" aria-hidden="true">
          <Tile name={t('landing.demoTeacher')} tone="teacher" />
          <Tile name={t('landing.demoYou')} tone="student" />
        </div>
      </div>
      <Chip
        delay={CHIP_DELAYS[0]}
        className="-bottom-5 left-2 sm:-left-6"
        title={t('landing.demoRecorded')}
        sub={t('landing.demoRecordedSub')}
        icon={<span className="size-2 rounded-full bg-destructive" aria-hidden="true" />}
      />
      <Chip
        delay={CHIP_DELAYS[1]}
        className="-top-4 right-2 sm:-right-4"
        title={t('landing.demoNotebook')}
        sub={t('landing.demoNotebookSub')}
        icon={<NotebookPenIcon className="size-4 text-brand" aria-hidden="true" />}
      />
    </figure>
  );
}
