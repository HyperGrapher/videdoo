import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import {
  LEARNABLE_LANGUAGES,
  SPECIALTIES,
  TEACHER_TYPES,
  type TeacherSearchParams,
} from '@videdoo/shared';
import { Button } from '@videdoo/ui/components/ui/button';
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldSet,
  FieldLegend,
} from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';
import { FilterChips, SegmentedControl } from '@videdoo/ui/patterns';
import { OptionSelect } from '~/components/option-select';
import { activeFilterKeys, withoutFilters } from '~/lib/teacher-filters';
import { useLanguageNames } from '~/lib/language-names';
import { useMoney } from '~/lib/use-money';

const ANY = 'any';

const priceSchema = z.object({
  minPrice: z
    .string()
    .trim()
    .regex(/^\d*([.,]\d+)?$/),
  maxPrice: z
    .string()
    .trim()
    .regex(/^\d*([.,]\d+)?$/),
});
type PriceForm = z.infer<typeof priceSchema>;

/** The text of a price field as a credit amount in the address; empty or invalid is no filter. */
function toCredits(value: string): number | undefined {
  const number = Number(value.replace(',', '.'));
  return value.trim() === '' || !Number.isFinite(number) || number < 0 ? undefined : number;
}

/**
 * The filter column of /teachers (spec §8.2). Every control writes the address at once (price
 * fields when they lose focus or on Enter). The same content sits in a sheet below 1024 px.
 */
export function TeacherFilters({
  search,
  onChange,
  idPrefix = 'f',
}: {
  search: TeacherSearchParams;
  onChange: (next: TeacherSearchParams) => void;
  /** Keeps ids unique while the column and the phone sheet are both in the page. */
  idPrefix?: string;
}) {
  const { t } = useTranslation('common');
  const names = useLanguageNames();
  const money = useMoney();
  const active = activeFilterKeys(search);

  const { register, handleSubmit, reset } = useForm<PriceForm>({
    resolver: zodResolver(priceSchema),
    defaultValues: { minPrice: '', maxPrice: '' },
  });
  // The address changes from outside too (a chip, Clear, the back button): the fields follow it.
  useEffect(
    () =>
      reset({
        minPrice: search.minPrice === undefined ? '' : String(search.minPrice),
        maxPrice: search.maxPrice === undefined ? '' : String(search.maxPrice),
      }),
    [search.minPrice, search.maxPrice, reset],
  );
  const commitPrice = handleSubmit((values) =>
    onChange({
      ...search,
      minPrice: toCredits(values.minPrice),
      maxPrice: toCredits(values.maxPrice),
    }),
  );

  const any = { value: ANY, label: t('teachers.any') };
  const languageOptions = [
    any,
    ...LEARNABLE_LANGUAGES.map((value) => ({ value, label: names(value) })),
  ];
  const typeOptions = [
    { value: ANY, label: t('teachers.typeAny') },
    ...TEACHER_TYPES.map((value) => ({ value, label: t(`teachers.types.${value}`) })),
  ];
  const pick = <K extends 'language' | 'speaks'>(key: K) => ({
    value: search[key] ?? ANY,
    onChange: (value: string) =>
      onChange({ ...search, [key]: value === ANY ? undefined : value } as TeacherSearchParams),
  });

  return (
    <div className="flex flex-col gap-5">
      <Field>
        <FieldLabel htmlFor={`${idPrefix}-language`}>{t('teachers.learn')}</FieldLabel>
        <OptionSelect id={`${idPrefix}-language`} options={languageOptions} {...pick('language')} />
      </Field>

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">{t('teachers.typeLabel')}</span>
        <SegmentedControl
          label={t('teachers.typeLabel')}
          value={search.type ?? ANY}
          options={typeOptions}
          onValueChange={(value) =>
            onChange({ ...search, type: value === ANY ? undefined : (value as 'professional') })
          }
          size="sm"
          className="max-w-full"
        />
      </div>

      <form noValidate onSubmit={commitPrice} aria-label={t('teachers.priceTitle')}>
        <FieldSet>
          <FieldLegend variant="label">{t('teachers.priceTitle')}</FieldLegend>
          <FieldGroup className="grid grid-cols-2 gap-2">
            <Field>
              <Input
                inputMode="decimal"
                placeholder={t('teachers.priceMin')}
                aria-label={t('teachers.minPrice')}
                {...register('minPrice', { onBlur: () => void commitPrice() })}
              />
            </Field>
            <Field>
              <Input
                inputMode="decimal"
                placeholder={t('teachers.priceMax')}
                aria-label={t('teachers.maxPrice')}
                {...register('maxPrice', { onBlur: () => void commitPrice() })}
              />
            </Field>
          </FieldGroup>
          {/* Two text fields and no button: without this, Enter would not submit the form. */}
          <button type="submit" tabIndex={-1} className="sr-only">
            {t('teachers.apply')}
          </button>
          <p className="text-caption text-muted-foreground">
            {t('teachers.priceNote', { amount: money.signedIn ? money.inCurrency(100) : '€1' })}
          </p>
        </FieldSet>
      </form>

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">{t('teachers.specialtyLabel')}</span>
        <div className="flex flex-wrap gap-2">
          <FilterChips
            label={t('teachers.specialtyLabel')}
            multiple={false}
            value={search.specialty ? [search.specialty] : []}
            options={SPECIALTIES.map((value) => ({
              value,
              label: t(`teachers.specialties.${value}`),
            }))}
            onValueChange={(next) =>
              onChange({ ...search, specialty: next[0] as TeacherSearchParams['specialty'] })
            }
            className="flex-wrap [&>div]:flex-wrap [&>div]:overflow-visible"
          />
        </div>
      </div>

      <Field>
        <FieldLabel htmlFor={`${idPrefix}-speaks`}>{t('teachers.speaks')}</FieldLabel>
        <OptionSelect id={`${idPrefix}-speaks`} options={languageOptions} {...pick('speaks')} />
      </Field>

      {active.length > 0 ? (
        <Button type="button" variant="ghost" onClick={() => onChange(withoutFilters(search))}>
          {t('teachers.clearFilters')}
        </Button>
      ) : null}
    </div>
  );
}
