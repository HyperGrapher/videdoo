import { z } from 'zod';
import { LEARNABLE_LANGUAGES } from './user';
import type { PolicySettings, PriceLimitCents } from './policy';
import { creditsToCents } from './money';

// Teacher applications, profiles and pricing (plan/02 "Users and teachers", plan/04 "Prices").

export const TEACHER_TYPES = ['professional', 'community'] as const;
export type TeacherType = (typeof TEACHER_TYPES)[number];

export const SPECIALTIES = ['conversation', 'business', 'exam', 'grammar', 'beginners'] as const;
export type Specialty = (typeof SPECIALTIES)[number];

/** A teacher teaches a language only as a native or C2 speaker (decision 5). */
export const TEACHING_LEVELS = ['native', 'C2'] as const;
export type TeachingLevel = (typeof TEACHING_LEVELS)[number];

export const SPOKEN_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'native'] as const;
export type SpokenLevel = (typeof SPOKEN_LEVELS)[number];

export const APPLICATION_STATUSES = ['draft', 'submitted', 'approved', 'rejected'] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const MAX_TEACHING_LANGUAGES = 3;
export const MAX_SPOKEN_LANGUAGES = 8;
export const HEADLINE_MIN = 10;
export const HEADLINE_MAX = 100;
export const ABOUT_MIN_WORDS = 60;
export const ABOUT_MAX_WORDS = 200;
export const MAX_CREDENTIALS = 5;
export const MAX_REJECTION_REASON = 1000;

export interface TeachingLanguage {
  code: (typeof LEARNABLE_LANGUAGES)[number];
  level: TeachingLevel;
}
export interface SpokenLanguage {
  code: (typeof LEARNABLE_LANGUAGES)[number];
  level: SpokenLevel;
}

export function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/** Files a teacher uploads with the application (stored in R2; plan/01). */
export const UPLOAD_PURPOSES = ['photo', 'introVideo', 'credential'] as const;
export type UploadPurpose = (typeof UPLOAD_PURPOSES)[number];

export const UPLOAD_RULES: Record<
  UploadPurpose,
  { contentTypes: readonly string[]; maxBytes: number }
> = {
  photo: { contentTypes: ['image/jpeg', 'image/png', 'image/webp'], maxBytes: 5 * 1024 * 1024 },
  introVideo: {
    contentTypes: ['video/mp4', 'video/webm', 'video/quicktime'],
    maxBytes: 200 * 1024 * 1024,
  },
  credential: {
    contentTypes: ['application/pdf', 'image/jpeg', 'image/png'],
    maxBytes: 10 * 1024 * 1024,
  },
};

const FILE_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'application/pdf': 'pdf',
};
export function fileExtension(contentType: string): string {
  return FILE_EXTENSIONS[contentType] ?? 'bin';
}

export function checkUpload(
  purpose: UploadPurpose,
  contentType: string,
  size: number,
): 'ok' | 'type' | 'size' {
  const rule = UPLOAD_RULES[purpose];
  if (!rule.contentTypes.includes(contentType)) return 'type';
  if (!Number.isInteger(size) || size <= 0 || size > rule.maxBytes) return 'size';
  return 'ok';
}

const languageCode = z.enum(LEARNABLE_LANGUAGES);

function uniqueCodes(items: { code: string }[]): boolean {
  return new Set(items.map((item) => item.code)).size === items.length;
}

export const teachingLanguageSchema = z.object({
  code: languageCode,
  level: z.enum(TEACHING_LEVELS),
});
export const spokenLanguageSchema = z.object({
  code: languageCode,
  level: z.enum(SPOKEN_LEVELS),
});

/** Fields of the application; the wizard validates them step by step and the server again on submit. */
export const applicationBaseSchema = z.object({
  type: z.enum(TEACHER_TYPES),
  teachingLanguages: z
    .array(teachingLanguageSchema)
    .min(1)
    .max(MAX_TEACHING_LANGUAGES)
    .refine(uniqueCodes),
  spokenLanguages: z.array(spokenLanguageSchema).max(MAX_SPOKEN_LANGUAGES).refine(uniqueCodes),
  headline: z.string().trim().min(HEADLINE_MIN).max(HEADLINE_MAX),
  about: z
    .string()
    .trim()
    .refine((text) => countWords(text) >= ABOUT_MIN_WORDS, { message: 'about_too_short' })
    .refine((text) => countWords(text) <= ABOUT_MAX_WORDS, { message: 'about_too_long' }),
  specialties: z
    .array(z.enum(SPECIALTIES))
    .min(1)
    .refine((items) => new Set(items).size === items.length),
  photoKey: z.string().min(1),
  introVideoKey: z.string().min(1),
  credentialKeys: z.array(z.string().min(1)).max(MAX_CREDENTIALS),
});

/** A professional teacher must upload at least one credential for the admin to check (decision A6). */
export const teacherApplicationSchema = applicationBaseSchema.superRefine((value, ctx) => {
  if (value.type === 'professional' && value.credentialKeys.length === 0) {
    ctx.addIssue({ code: 'custom', path: ['credentialKeys'], message: 'credentials_required' });
  }
});
export type TeacherApplicationInput = z.infer<typeof teacherApplicationSchema>;

export const rejectionSchema = z.object({
  reason: z.string().trim().min(1).max(MAX_REJECTION_REASON),
});

// ---------------------------------------------------------------------------------------------
// Pricing

export const PACKAGE_SIZES = [5, 10, 15, 20] as const;
export type PackageSize = (typeof PACKAGE_SIZES)[number];
export const packageDiscountKey = (size: PackageSize) => `pack${size}` as const;

/** Prices in credit cents; a missing price means "not offered". */
export interface LessonPrices {
  trial25?: number;
  trial50?: number;
  lesson25?: number;
  lesson50?: number;
}
/** Discount per package size, in whole percent. */
export interface PackageDiscounts {
  pack5?: number;
  pack10?: number;
  pack15?: number;
  pack20?: number;
}

export type PricingIssueCode =
  | 'PRICE_REQUIRED'
  | 'PRICE_BELOW_MIN'
  | 'PRICE_ABOVE_MAX'
  | 'PRICE_INVALID'
  | 'TRIAL_PRICE_REQUIRED'
  | 'DISCOUNT_INVALID'
  | 'DISCOUNT_TOO_HIGH';

export interface PricingIssue {
  field: keyof LessonPrices | keyof PackageDiscounts | 'lesson';
  code: PricingIssueCode;
}

export interface PricingInput {
  prices: LessonPrices;
  discounts: PackageDiscounts;
  offersTrial: boolean;
}

export const LESSON_PRICE_FIELDS = ['lesson25', 'lesson50', 'trial25', 'trial50'] as const;

/**
 * The one place the pricing rules live (plan/04): every price is within the limits of the teacher
 * type, whatever the lesson length (decision A5); at least one regular lesson price is set; trial
 * prices are set exactly when trials are offered; discounts are whole percentages up to the maximum.
 */
export function validatePricing(
  input: PricingInput,
  limits: PriceLimitCents,
  maxDiscountPct: number,
): PricingIssue[] {
  const issues: PricingIssue[] = [];
  const checkPrice = (field: keyof LessonPrices) => {
    const value = input.prices[field];
    if (value === undefined) return;
    if (!Number.isSafeInteger(value) || value <= 0) issues.push({ field, code: 'PRICE_INVALID' });
    else if (value < limits.min) issues.push({ field, code: 'PRICE_BELOW_MIN' });
    else if (value > limits.max) issues.push({ field, code: 'PRICE_ABOVE_MAX' });
  };

  if (input.prices.lesson25 === undefined && input.prices.lesson50 === undefined) {
    issues.push({ field: 'lesson', code: 'PRICE_REQUIRED' });
  }
  checkPrice('lesson25');
  checkPrice('lesson50');

  if (input.offersTrial) {
    if (input.prices.trial25 === undefined && input.prices.trial50 === undefined) {
      issues.push({ field: 'trial25', code: 'TRIAL_PRICE_REQUIRED' });
    }
    checkPrice('trial25');
    checkPrice('trial50');
  } else if (input.prices.trial25 !== undefined || input.prices.trial50 !== undefined) {
    // Trial prices without offering a trial would be silently ignored.
    issues.push({ field: 'trial25', code: 'PRICE_INVALID' });
  }

  for (const size of PACKAGE_SIZES) {
    const key = packageDiscountKey(size);
    const value = input.discounts[key];
    if (value === undefined) continue;
    if (!Number.isInteger(value) || value < 0)
      issues.push({ field: key, code: 'DISCOUNT_INVALID' });
    else if (value > maxDiscountPct) issues.push({ field: key, code: 'DISCOUNT_TOO_HIGH' });
  }
  return issues;
}

/** The limits of a teacher type from the policy. */
export function priceLimitsFor(policy: PolicySettings, type: TeacherType): PriceLimitCents {
  return policy.priceLimitsCents[type];
}

/** Form values are in credits (what the teacher types); the server stores cents. */
export interface PricingFormValues {
  lesson25?: number;
  lesson50?: number;
  offersTrial: boolean;
  trial25?: number;
  trial50?: number;
  pack5?: number;
  pack10?: number;
  pack15?: number;
  pack20?: number;
}

export function pricingFromForm(values: PricingFormValues): PricingInput {
  const cents = (credits: number | undefined) =>
    credits === undefined || Number.isNaN(credits) ? undefined : creditsToCents(credits);
  const pct = (value: number | undefined) =>
    value === undefined || Number.isNaN(value) ? undefined : value;
  return {
    offersTrial: values.offersTrial,
    prices: {
      lesson25: cents(values.lesson25),
      lesson50: cents(values.lesson50),
      trial25: values.offersTrial ? cents(values.trial25) : undefined,
      trial50: values.offersTrial ? cents(values.trial50) : undefined,
    },
    discounts: {
      pack5: pct(values.pack5),
      pack10: pct(values.pack10),
      pack15: pct(values.pack15),
      pack20: pct(values.pack20),
    },
  };
}

/** Drops undefined entries so the objects can be stored in Convex. */
export function compact<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}
