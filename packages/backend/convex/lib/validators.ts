import { v, type Infer } from 'convex/values';
import type {
  DisplayCurrency,
  LearnableLanguage,
  LearningLevel,
  Role,
  ThemeChoice,
  UiLanguage,
  UserStatus,
} from '@videdoo/shared';

export const roleValidator = v.union(
  v.literal('student'),
  v.literal('teacher'),
  v.literal('admin'),
);
export const uiLanguageValidator = v.union(v.literal('tr'), v.literal('en'));
export const displayCurrencyValidator = v.union(
  v.literal('EUR'),
  v.literal('USD'),
  v.literal('TRY'),
);
export const themeValidator = v.union(v.literal('light'), v.literal('dark'), v.literal('system'));
export const userStatusValidator = v.union(v.literal('active'), v.literal('suspended'));
export const levelValidator = v.union(
  v.literal('A1'),
  v.literal('A2'),
  v.literal('B1'),
  v.literal('B2'),
  v.literal('C1'),
  v.literal('C2'),
  v.literal('unsure'),
);
export const learnableLanguageValidator = v.union(
  v.literal('ar'),
  v.literal('de'),
  v.literal('en'),
  v.literal('es'),
  v.literal('fr'),
  v.literal('it'),
  v.literal('ja'),
  v.literal('ko'),
  v.literal('nl'),
  v.literal('pl'),
  v.literal('pt'),
  v.literal('ru'),
  v.literal('sv'),
  v.literal('tr'),
  v.literal('zh'),
);

export const learningEntryValidator = v.object({
  language: learnableLanguageValidator,
  level: levelValidator,
  goals: v.optional(v.string()),
});

// Compile-time check that these validators and the shared constants describe the same values.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
const _same: [
  Same<Infer<typeof roleValidator>, Role>,
  Same<Infer<typeof uiLanguageValidator>, UiLanguage>,
  Same<Infer<typeof displayCurrencyValidator>, DisplayCurrency>,
  Same<Infer<typeof themeValidator>, ThemeChoice>,
  Same<Infer<typeof userStatusValidator>, UserStatus>,
  Same<Infer<typeof levelValidator>, LearningLevel>,
  Same<Infer<typeof learnableLanguageValidator>, LearnableLanguage>,
] = [true, true, true, true, true, true, true];
void _same;
