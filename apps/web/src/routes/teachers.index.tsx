import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '@videdoo/backend/api';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { useEffect } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import {
  LEARNABLE_LANGUAGES,
  SPECIALTIES,
  TEACHER_SORTS,
  TEACHER_TYPES,
  creditsToCents,
  teacherSearchSchema,
  type TeacherSearchParams,
} from '@videdoo/shared';
import { Button } from '@videdoo/ui/components/ui/button';
import { Card, CardContent } from '@videdoo/ui/components/ui/card';
import { Field, FieldGroup, FieldLabel } from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';
import { BrowseFrame } from '~/components/browse-frame';
import { OptionSelect } from '~/components/option-select';
import { TeacherCard } from '~/components/teacher-card';
import { useLanguageNames } from '~/lib/language-names';

export const Route = createFileRoute('/teachers/')({
  validateSearch: (search: Record<string, unknown>) => teacherSearchSchema.parse(search),
  component: Teachers,
});

const ANY = 'any';

/** What the filter form holds: text for every field, "any" for an empty choice. */
const filterFormSchema = z.object({
  q: z.string().trim().max(100),
  language: z.string(),
  type: z.string(),
  specialty: z.string(),
  speaks: z.string(),
  minPrice: z.string(),
  maxPrice: z.string(),
  sort: z.string(),
});
type FilterForm = z.infer<typeof filterFormSchema>;

function toForm(params: TeacherSearchParams): FilterForm {
  return {
    q: params.q ?? '',
    language: params.language ?? ANY,
    type: params.type ?? ANY,
    specialty: params.specialty ?? ANY,
    speaks: params.speaks ?? ANY,
    minPrice: params.minPrice === undefined ? '' : String(params.minPrice),
    maxPrice: params.maxPrice === undefined ? '' : String(params.maxPrice),
    sort: params.sort,
  };
}

/** Back to the address format; values the schema does not accept are dropped. */
function toSearch(values: FilterForm): TeacherSearchParams {
  const pick = (value: string) => (value === ANY || value === '' ? undefined : value);
  return teacherSearchSchema.parse({
    q: pick(values.q),
    language: pick(values.language),
    type: pick(values.type),
    specialty: pick(values.specialty),
    speaks: pick(values.speaks),
    minPrice: pick(values.minPrice),
    maxPrice: pick(values.maxPrice),
    sort: values.sort,
  });
}

function Teachers() {
  const { t } = useTranslation('common');
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const names = useLanguageNames();

  const { register, handleSubmit, reset, setValue, control } = useForm<FilterForm>({
    resolver: zodResolver(filterFormSchema),
    defaultValues: toForm(search),
  });
  // The top-bar search and the back button change the address; the form follows it.
  useEffect(() => reset(toForm(search)), [search, reset]);

  const result = useQuery(api.teachers.search, {
    q: search.q,
    language: search.language,
    type: search.type,
    specialty: search.specialty,
    speaks: search.speaks,
    minPriceCents: search.minPrice === undefined ? undefined : creditsToCents(search.minPrice),
    maxPriceCents: search.maxPrice === undefined ? undefined : creditsToCents(search.maxPrice),
    sort: search.sort,
  });

  const filterValues = useWatch({ control });
  const any = { value: ANY, label: t('teachers.any') };
  const languageOptions = [
    any,
    ...LEARNABLE_LANGUAGES.map((value) => ({ value, label: names(value) })),
  ];
  const typeOptions = [
    any,
    ...TEACHER_TYPES.map((value) => ({ value, label: t(`teachers.types.${value}`) })),
  ];
  const specialtyOptions = [
    any,
    ...SPECIALTIES.map((value) => ({ value, label: t(`teachers.specialties.${value}`) })),
  ];
  const sortOptions = TEACHER_SORTS.map((value) => ({
    value,
    label: t(`teachers.sorts.${value}`),
  }));
  const choice = (name: 'language' | 'type' | 'specialty' | 'speaks' | 'sort') => ({
    value: filterValues[name] ?? ANY,
    onChange: (value: string) => setValue(name, value, { shouldDirty: true }),
  });

  return (
    <BrowseFrame>
      <h1 className="text-2xl font-semibold tracking-tight">{t('teachers.title')}</h1>
      <p className="text-sm text-muted-foreground">{t('teachers.intro')}</p>

      <Card>
        <CardContent>
          <form
            noValidate
            aria-label={t('teachers.filters')}
            onSubmit={handleSubmit((values) => {
              void navigate({ search: toSearch(values), replace: false });
            })}
          >
            <FieldGroup className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field className="sm:col-span-2">
                <FieldLabel htmlFor="f-q">{t('teachers.q')}</FieldLabel>
                <Input
                  id="f-q"
                  type="search"
                  placeholder={t('teachers.qPlaceholder')}
                  {...register('q')}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="f-language">{t('teachers.language')}</FieldLabel>
                <OptionSelect id="f-language" options={languageOptions} {...choice('language')} />
              </Field>
              <Field>
                <FieldLabel htmlFor="f-type">{t('teachers.type')}</FieldLabel>
                <OptionSelect id="f-type" options={typeOptions} {...choice('type')} />
              </Field>
              <Field>
                <FieldLabel htmlFor="f-specialty">{t('teachers.specialty')}</FieldLabel>
                <OptionSelect
                  id="f-specialty"
                  options={specialtyOptions}
                  {...choice('specialty')}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="f-speaks">{t('teachers.speaks')}</FieldLabel>
                <OptionSelect id="f-speaks" options={languageOptions} {...choice('speaks')} />
              </Field>
              <Field>
                <FieldLabel htmlFor="f-min">{t('teachers.minPrice')}</FieldLabel>
                <Input id="f-min" inputMode="decimal" {...register('minPrice')} />
              </Field>
              <Field>
                <FieldLabel htmlFor="f-max">{t('teachers.maxPrice')}</FieldLabel>
                <Input id="f-max" inputMode="decimal" {...register('maxPrice')} />
              </Field>
              <Field>
                <FieldLabel htmlFor="f-sort">{t('teachers.sort')}</FieldLabel>
                <OptionSelect id="f-sort" options={sortOptions} {...choice('sort')} />
              </Field>
              <div className="flex items-end gap-2">
                <Button type="submit">{t('teachers.apply')}</Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    void navigate({ search: toSearch(toForm({ sort: 'recommended' })) })
                  }
                >
                  {t('teachers.reset')}
                </Button>
              </div>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>

      {result === undefined ? (
        <output className="text-muted-foreground">{t('teachers.loading')}</output>
      ) : (
        <>
          <output className="block text-sm text-muted-foreground" data-testid="teacher-count">
            {t('teachers.results', { count: result.total })}
          </output>
          {result.items.length === 0 ? (
            <p data-testid="teachers-empty">{t('teachers.empty')}</p>
          ) : (
            <ul className="flex flex-col gap-3" aria-label={t('teachers.title')}>
              {result.items.map((teacher) => (
                <li key={teacher._id}>
                  <TeacherCard teacher={teacher} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </BrowseFrame>
  );
}
