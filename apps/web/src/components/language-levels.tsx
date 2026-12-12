import { LEARNABLE_LANGUAGES } from '@videdoo/shared';
import { Checkbox } from '@videdoo/ui/components/ui/checkbox';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@videdoo/ui/components/ui/field';
import { useLanguageNames } from '~/lib/language-names';
import { OptionSelect } from './option-select';

interface Entry<L extends string> {
  code: (typeof LEARNABLE_LANGUAGES)[number];
  level: L;
}

interface LanguageLevelsProps<L extends string> {
  idPrefix: string;
  legend: string;
  hint: string;
  value: Entry<L>[];
  onChange: (value: Entry<L>[]) => void;
  levels: readonly { value: L; label: string }[];
  /** The level a language gets when it is ticked. */
  defaultLevel: L;
  max: number;
  levelLabel: (language: string) => string;
  error?: string | undefined;
}

/** A list of languages to tick, each with a level. Used for the languages a teacher teaches and speaks. */
export function LanguageLevels<L extends string>({
  idPrefix,
  legend,
  hint,
  value,
  onChange,
  levels,
  defaultLevel,
  max,
  levelLabel,
  error,
}: LanguageLevelsProps<L>) {
  const names = useLanguageNames();

  return (
    <FieldSet aria-invalid={!!error}>
      <FieldLegend variant="label">{legend}</FieldLegend>
      <FieldDescription>{hint}</FieldDescription>
      <ul className="grid gap-3 sm:grid-cols-2">
        {LEARNABLE_LANGUAGES.map((code) => {
          const entry = value.find((item) => item.code === code);
          const full = !entry && value.length >= max;
          return (
            <li key={code} className="flex flex-col gap-2 rounded-lg border p-3">
              <Field orientation="horizontal">
                <Checkbox
                  id={`${idPrefix}-${code}`}
                  checked={!!entry}
                  disabled={full}
                  onCheckedChange={(checked) =>
                    onChange(
                      checked
                        ? [...value, { code, level: defaultLevel }]
                        : value.filter((item) => item.code !== code),
                    )
                  }
                />
                <FieldLabel htmlFor={`${idPrefix}-${code}`}>{names(code)}</FieldLabel>
              </Field>
              {entry ? (
                <Field>
                  <FieldLabel htmlFor={`${idPrefix}-${code}-level`} className="text-xs">
                    {levelLabel(names(code))}
                  </FieldLabel>
                  <OptionSelect
                    id={`${idPrefix}-${code}-level`}
                    value={entry.level}
                    options={levels}
                    onChange={(level) =>
                      onChange(
                        value.map((item) => (item.code === code ? { ...item, level } : item)),
                      )
                    }
                  />
                </Field>
              ) : null}
            </li>
          );
        })}
      </ul>
      {error ? <FieldError>{error}</FieldError> : null}
    </FieldSet>
  );
}
