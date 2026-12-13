import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { UploadItem } from '@videdoo/shared/desktop-bridge';
import { Badge } from '@videdoo/ui/components/ui/badge';
import { Card, CardContent } from '@videdoo/ui/components/ui/card';
import { bridge } from '../lib/bridge';

const percentOf = (item: UploadItem): number =>
  item.bytesTotal === 0
    ? 0
    : Math.min(100, Math.floor((item.bytesUploaded / item.bytesTotal) * 100));

/** The recording uploads: progress, deadline and what to do when one needs help (plan/07). */
export function UploadsSection({
  names,
  timeZone,
}: {
  /** lesson id → the student's name, for the lessons the home screen knows. */
  names: ReadonlyMap<string, string>;
  timeZone: string;
}) {
  const { t, i18n } = useTranslation('common');
  const [items, setItems] = useState<UploadItem[]>([]);

  useEffect(() => {
    let alive = true;
    void bridge.uploads.list().then((list) => {
      if (alive) setItems(list);
    });
    const off = bridge.uploads.onProgress(setItems);
    return () => {
      alive = false;
      off();
    };
  }, []);

  const dueFormat = useMemo(
    () =>
      new Intl.DateTimeFormat(i18n.language, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        timeZone,
      }),
    [i18n.language, timeZone],
  );

  if (items.length === 0) return null;

  return (
    <section aria-labelledby="home-uploads" className="flex flex-col gap-3" data-testid="uploads">
      <h2 id="home-uploads" className="text-lg font-medium">
        {t('desktop.uploads.title')}
      </h2>
      <ul className="flex flex-col gap-3">
        {items.map((item) => {
          const name = names.get(item.lessonId);
          const label = name
            ? t('desktop.uploads.lesson', { name })
            : t('desktop.uploads.lessonUnknown');
          const percent = item.state === 'done' ? 100 : percentOf(item);
          const open = item.state !== 'done' && item.state !== 'failed';
          return (
            <li key={item.lessonId} data-testid="upload-item" data-state={item.state}>
              <Card>
                <CardContent className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-medium">{label}</h3>
                    <Badge variant={item.state === 'failed' ? 'destructive' : 'secondary'}>
                      {t(`desktop.uploads.state.${item.state}`)}
                    </Badge>
                  </div>
                  {open || item.state === 'done' ? (
                    <div className="flex items-center gap-3">
                      <progress
                        className="h-2 flex-1 accent-primary"
                        max={100}
                        value={percent}
                        aria-label={label}
                      />
                      <span className="w-12 text-end text-sm tabular-nums text-muted-foreground">
                        {t('desktop.uploads.percent', { percent })}
                      </span>
                    </div>
                  ) : null}
                  {item.dueAt !== null && open ? (
                    <p className="text-sm text-muted-foreground">
                      {t('desktop.uploads.due', { time: dueFormat.format(item.dueAt) })}
                    </p>
                  ) : null}
                  {item.state === 'done' && item.late ? (
                    <p className="text-sm text-muted-foreground">{t('desktop.uploads.late')}</p>
                  ) : null}
                  {item.error ? (
                    <output className="block text-sm text-destructive">
                      {t(`desktop.uploads.error.${item.error}`, {
                        defaultValue: t('desktop.uploads.error.other', { code: item.error }),
                      })}
                    </output>
                  ) : null}
                </CardContent>
              </Card>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
