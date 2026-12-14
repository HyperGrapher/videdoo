import { useTranslation } from 'react-i18next';
import { Badge } from '@videdoo/ui/components/ui/badge';
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from '@videdoo/ui/components/ui/hover-card';
import { PersonAvatar, RatingStars } from '@videdoo/ui/patterns';
import { useLanguageNames } from '~/lib/language-names';
import { useMoney } from '~/lib/use-money';
import { RouterLink } from './router-link';

export interface TeacherPreviewData {
  /** The profile id (the `/teachers/:id` address). */
  profileId: string;
  name: string;
  photoUrl?: string | null;
  type: 'professional' | 'community';
  /** Language codes the teacher teaches. */
  languages: string[];
  headline?: string;
  rating?: { avg: number; count: number };
  price?: { cents: number; minutes: number };
}

/**
 * A teacher's name that opens a small preview on hover and keyboard focus (spec §6.5): photo, type,
 * languages, rating, headline and the price. The preview only repeats what the profile says, so
 * nothing depends on it; touch screens simply follow the link.
 */
export function TeacherPreview({
  teacher,
  className,
  children,
}: {
  teacher: TeacherPreviewData;
  className?: string;
  children: React.ReactNode;
}) {
  const { t } = useTranslation('common');
  const names = useLanguageNames();
  const money = useMoney();
  return (
    <HoverCard>
      <HoverCardTrigger
        delay={350}
        render={<RouterLink href={`/teachers/${teacher.profileId}`} className={className} />}
      >
        {children}
      </HoverCardTrigger>
      <HoverCardContent align="start" className="w-72 p-3" data-testid="teacher-preview">
        <div className="flex items-start gap-3">
          <PersonAvatar person={{ name: teacher.name, imageUrl: teacher.photoUrl ?? undefined }} />
          <div className="flex min-w-0 flex-col gap-1">
            <p className="truncate text-sm font-medium">{teacher.name}</p>
            <Badge
              variant={teacher.type === 'professional' ? 'default' : 'secondary'}
              className="w-fit"
            >
              {t(`teachers.types.${teacher.type}`)}
            </Badge>
          </div>
        </div>
        <div className="mt-2 flex flex-col gap-1.5 text-sm">
          <p className="text-muted-foreground">
            {t('teachers.teaches', {
              languages: teacher.languages.map((c) => names(c)).join(', '),
            })}
          </p>
          {teacher.rating && teacher.rating.count > 0 ? (
            <p className="inline-flex items-center gap-1.5">
              <RatingStars value={teacher.rating.avg} />
              <span className="tabular-nums">
                {t('teachers.card.ratingLine', {
                  rating: teacher.rating.avg.toFixed(1),
                  count: teacher.rating.count,
                })}
              </span>
            </p>
          ) : null}
          {teacher.headline ? <p className="line-clamp-3">{teacher.headline}</p> : null}
          {teacher.price ? (
            <p className="tabular-nums">
              {t('myTeachers.pricePer', {
                price: money.credits(teacher.price.cents),
                minutes: teacher.price.minutes,
              })}
            </p>
          ) : null}
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}
