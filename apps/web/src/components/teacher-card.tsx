import type { api } from '@videdoo/backend/api';
import type { FunctionReturnType } from 'convex/server';
import { useTranslation } from 'react-i18next';
import { Badge } from '@videdoo/ui/components/ui/badge';
import { Card, CardContent } from '@videdoo/ui/components/ui/card';
import { useLanguageNames } from '~/lib/language-names';
import { useMoney } from '~/lib/use-money';
import { RouterLink } from './router-link';

export type TeacherCardData = FunctionReturnType<typeof api.teachers.search>['items'][number];

/** The photo, or the first letter of the name when the link to the photo is not available. */
export function TeacherPhoto({
  url,
  name,
  className,
}: {
  url: string | null;
  name: string;
  className: string;
}) {
  const { t } = useTranslation('common');
  if (!url) {
    return (
      <div
        aria-hidden="true"
        className={`${className} flex items-center justify-center bg-muted text-2xl font-semibold text-muted-foreground`}
      >
        {name.slice(0, 1).toUpperCase()}
      </div>
    );
  }
  return (
    <img
      src={url}
      alt={t('teachers.photoAlt', { name })}
      className={`${className} object-cover`}
      loading="lazy"
    />
  );
}

/** One result of the teacher search. The whole card is a link to the profile. */
export function TeacherCard({ teacher }: { teacher: TeacherCardData }) {
  const { t } = useTranslation('common');
  const names = useLanguageNames();
  const money = useMoney();
  const languages = teacher.teachingLanguages.map((l) => names(l.code)).join(', ');

  return (
    <Card className="relative transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-muted/40">
      <CardContent className="flex gap-4">
        <TeacherPhoto
          url={teacher.photoUrl}
          name={teacher.displayName}
          className="size-20 shrink-0 rounded-lg"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="text-lg leading-tight font-semibold">
            <RouterLink
              href={`/teachers/${teacher._id}`}
              className="outline-none after:absolute after:inset-0"
            >
              {teacher.displayName}
            </RouterLink>
          </h2>
          <p className="text-sm text-muted-foreground">{t('teachers.teaches', { languages })}</p>
          <p className="line-clamp-2 text-sm">{teacher.headline}</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <Badge variant={teacher.type === 'professional' ? 'default' : 'secondary'}>
              {t(`teachers.types.${teacher.type}`)}
            </Badge>
            {teacher.offersTrial ? <Badge variant="outline">{t('teachers.trial')}</Badge> : null}
          </div>
        </div>
        {teacher.fromPriceCents !== undefined ? (
          <div className="shrink-0 text-right">
            <p className="font-semibold tabular-nums">
              {t('teachers.from', { price: money.credits(teacher.fromPriceCents) })}
            </p>
            {money.signedIn ? (
              <p className="text-xs text-muted-foreground">
                {money.inCurrency(teacher.fromPriceCents)}
              </p>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
