import {
  BadgeCheckIcon,
  CalendarDaysIcon,
  LanguagesIcon,
  MessagesSquareIcon,
  TargetIcon,
  UsersIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@videdoo/ui/components/ui/badge';
import { SectionCard } from '@videdoo/ui/patterns';
import type { TeacherCardData } from '~/components/teacher-card';
import { useLanguageNames } from '~/lib/language-names';

type LucideIcon = typeof LanguagesIcon;

function Row({
  icon: Icon,
  label,
  children,
}: {
  icon: LucideIcon;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-1.5 py-3 first:pt-0 last:pb-0 sm:grid-cols-[170px_minmax(0,1fr)] sm:items-center sm:gap-4">
      <dt className="flex items-center gap-2 text-sm text-muted-foreground">
        <Icon aria-hidden="true" className="size-4 shrink-0" />
        {label}
      </dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

/**
 * The teacher's resume on the profile (spec §8.3): whether qualifications were checked, the
 * languages with levels, focus and the month they joined. Credentials stay private to the admin.
 */
export function ResumeCard({ teacher }: { teacher: TeacherCardData }) {
  const { t, i18n } = useTranslation('common');
  const names = useLanguageNames();
  const level = (code: string) => t(`teachers.levels.${code}`);
  const since = new Intl.DateTimeFormat(i18n.language, { month: 'long', year: 'numeric' }).format(
    teacher.registeredAt,
  );
  const professional = teacher.type === 'professional';
  const TypeIcon = professional ? BadgeCheckIcon : UsersIcon;
  const languages = (list: { code: string; level: string }[], variant: 'default' | 'outline') => (
    <ul className="flex flex-wrap gap-1.5">
      {list.map((l) => (
        <li key={l.code}>
          <Badge variant={variant}>
            {names(l.code)} · {level(l.level)}
          </Badge>
        </li>
      ))}
    </ul>
  );

  return (
    <SectionCard title={t('teachers.profile.resume')} contentClassName="gap-4">
      <div className="flex items-start gap-3 rounded-xl bg-muted/50 p-3">
        <span
          aria-hidden="true"
          className={
            professional
              ? 'grid size-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand-soft-foreground'
              : 'grid size-9 shrink-0 place-items-center rounded-lg bg-card text-muted-foreground'
          }
        >
          <TypeIcon className="size-5" />
        </span>
        <p className="self-center text-sm">{t(`teachers.profile.resumeType.${teacher.type}`)}</p>
      </div>
      <dl className="flex flex-col divide-y">
        <Row icon={LanguagesIcon} label={t('teachers.profile.teachesLabel')}>
          {languages(teacher.teachingLanguages, 'default')}
        </Row>
        {teacher.spokenLanguages.length > 0 ? (
          <Row icon={MessagesSquareIcon} label={t('teachers.profile.speaksLabel')}>
            {languages(teacher.spokenLanguages, 'outline')}
          </Row>
        ) : null}
        {teacher.specialties.length > 0 ? (
          <Row icon={TargetIcon} label={t('teachers.profile.specialties')}>
            {teacher.specialties.map((s) => t(`teachers.specialties.${s}`)).join(', ')}
          </Row>
        ) : null}
        <Row icon={CalendarDaysIcon} label={t('teachers.profile.statSince')}>
          {since}
        </Row>
      </dl>
    </SectionCard>
  );
}
