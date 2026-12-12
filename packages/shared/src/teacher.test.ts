import { describe, expect, it } from 'vitest';
import { DEFAULT_POLICY } from './policy';
import { teacherSearchSchema } from './schemas/teacher-search';
import {
  ABOUT_MAX_WORDS,
  ABOUT_MIN_WORDS,
  checkUpload,
  compact,
  countWords,
  fileExtension,
  priceLimitsFor,
  pricingFromForm,
  teacherApplicationSchema,
  validatePricing,
  type PricingInput,
} from './teacher';

const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');

const validApplication = {
  type: 'community' as const,
  teachingLanguages: [{ code: 'es' as const, level: 'native' as const }],
  spokenLanguages: [{ code: 'en' as const, level: 'C1' as const }],
  headline: 'Friendly Spanish conversation practice',
  about: words(80),
  specialties: ['conversation' as const],
  photoKey: 'teacher-applications/u1/photo/a.jpg',
  introVideoKey: 'teacher-applications/u1/introVideo/a.mp4',
  credentialKeys: [] as string[],
};

describe('countWords', () => {
  it('counts words separated by any whitespace', () => {
    expect(countWords('')).toBe(0);
    expect(countWords('   ')).toBe(0);
    expect(countWords('one')).toBe(1);
    expect(countWords('  one   two\nthree\t four ')).toBe(4);
  });
});

describe('teacherApplicationSchema', () => {
  it('accepts a complete community application', () => {
    expect(teacherApplicationSchema.safeParse(validApplication).success).toBe(true);
  });

  it('keeps the about text between 60 and 200 words', () => {
    const ok = (n: number) =>
      teacherApplicationSchema.safeParse({ ...validApplication, about: words(n) }).success;
    expect(ok(ABOUT_MIN_WORDS - 1)).toBe(false);
    expect(ok(ABOUT_MIN_WORDS)).toBe(true);
    expect(ok(ABOUT_MAX_WORDS)).toBe(true);
    expect(ok(ABOUT_MAX_WORDS + 1)).toBe(false);
  });

  it('needs a credential from a professional teacher only', () => {
    const professional = { ...validApplication, type: 'professional' as const };
    const noCredential = teacherApplicationSchema.safeParse(professional);
    expect(noCredential.success).toBe(false);
    expect(noCredential.error?.issues[0]?.path).toEqual(['credentialKeys']);
    expect(
      teacherApplicationSchema.safeParse({ ...professional, credentialKeys: ['k1'] }).success,
    ).toBe(true);
  });

  it('rejects duplicates, empty lists and too many items', () => {
    const bad = (patch: object) =>
      teacherApplicationSchema.safeParse({ ...validApplication, ...patch }).success;
    expect(bad({ teachingLanguages: [] })).toBe(false);
    expect(
      bad({
        teachingLanguages: [
          { code: 'es', level: 'native' },
          { code: 'es', level: 'C2' },
        ],
      }),
    ).toBe(false);
    expect(
      bad({
        teachingLanguages: ['es', 'de', 'fr', 'it'].map((code) => ({ code, level: 'native' })),
      }),
    ).toBe(false);
    expect(
      bad({
        spokenLanguages: [
          { code: 'en', level: 'C1' },
          { code: 'en', level: 'B2' },
        ],
      }),
    ).toBe(false);
    expect(bad({ specialties: [] })).toBe(false);
    expect(bad({ specialties: ['conversation', 'conversation'] })).toBe(false);
    expect(bad({ credentialKeys: ['a', 'b', 'c', 'd', 'e', 'f'] })).toBe(false);
  });

  it('only teaches languages the platform offers, and only as native or C2', () => {
    const bad = (patch: object) =>
      teacherApplicationSchema.safeParse({ ...validApplication, ...patch }).success;
    expect(bad({ teachingLanguages: [{ code: 'ja', level: 'native' }] })).toBe(false);
    expect(bad({ teachingLanguages: [{ code: 'es', level: 'C1' }] })).toBe(false);
  });

  it('trims the headline and keeps it between 10 and 100 characters', () => {
    const ok = (headline: string) =>
      teacherApplicationSchema.safeParse({ ...validApplication, headline }).success;
    expect(ok('short')).toBe(false);
    expect(ok('  0123456789  ')).toBe(true);
    expect(ok('x'.repeat(100))).toBe(true);
    expect(ok('x'.repeat(101))).toBe(false);
    expect(ok('         ')).toBe(false);
  });
});

describe('checkUpload', () => {
  it('limits type and size per purpose', () => {
    expect(checkUpload('photo', 'image/jpeg', 1000)).toBe('ok');
    expect(checkUpload('photo', 'image/gif', 1000)).toBe('type');
    expect(checkUpload('photo', 'image/png', 5 * 1024 * 1024)).toBe('ok');
    expect(checkUpload('photo', 'image/png', 5 * 1024 * 1024 + 1)).toBe('size');
    expect(checkUpload('introVideo', 'video/mp4', 200 * 1024 * 1024)).toBe('ok');
    expect(checkUpload('introVideo', 'application/pdf', 10)).toBe('type');
    expect(checkUpload('credential', 'application/pdf', 10)).toBe('ok');
    expect(checkUpload('credential', 'video/mp4', 10)).toBe('type');
    expect(checkUpload('photo', 'image/png', 0)).toBe('size');
    expect(checkUpload('photo', 'image/png', 1.5)).toBe('size');
    expect(checkUpload('photo', 'image/png', Number.NaN)).toBe('size');
  });

  it('picks the extension from the content type', () => {
    expect(fileExtension('image/webp')).toBe('webp');
    expect(fileExtension('application/pdf')).toBe('pdf');
    expect(fileExtension('text/html')).toBe('bin');
  });
});

describe('validatePricing', () => {
  const community = priceLimitsFor(DEFAULT_POLICY, 'community'); // 5 to 120 credits
  const professional = priceLimitsFor(DEFAULT_POLICY, 'professional'); // 10 to 120 credits
  const max = DEFAULT_POLICY.maxPackageDiscountPct;
  const check = (input: Partial<PricingInput>, limits = community) =>
    validatePricing({ prices: {}, discounts: {}, offersTrial: false, ...input }, limits, max);

  it('needs one regular lesson price', () => {
    expect(check({})).toEqual([{ field: 'lesson', code: 'PRICE_REQUIRED' }]);
    expect(check({ prices: { lesson25: 1500 } })).toEqual([]);
    expect(check({ prices: { lesson50: 2500 } })).toEqual([]);
  });

  it('keeps every price within the limits of the teacher type, whatever the length', () => {
    expect(check({ prices: { lesson25: 499 } })).toEqual([
      { field: 'lesson25', code: 'PRICE_BELOW_MIN' },
    ]);
    expect(check({ prices: { lesson25: 500 } })).toEqual([]);
    expect(check({ prices: { lesson50: 12_000 } })).toEqual([]);
    expect(check({ prices: { lesson50: 12_001 } })).toEqual([
      { field: 'lesson50', code: 'PRICE_ABOVE_MAX' },
    ]);
    // The same 7-credit price is fine for a community teacher and too low for a professional.
    expect(check({ prices: { lesson25: 700 } }, community)).toEqual([]);
    expect(check({ prices: { lesson25: 700 } }, professional)).toEqual([
      { field: 'lesson25', code: 'PRICE_BELOW_MIN' },
    ]);
  });

  it('rejects prices that are not whole positive cents', () => {
    for (const bad of [0, -5, 1500.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(check({ prices: { lesson25: bad } })).toEqual([
        { field: 'lesson25', code: 'PRICE_INVALID' },
      ]);
    }
  });

  it('asks for a trial price exactly when trials are offered', () => {
    expect(check({ prices: { lesson25: 1500 }, offersTrial: true })).toEqual([
      { field: 'trial25', code: 'TRIAL_PRICE_REQUIRED' },
    ]);
    expect(check({ prices: { lesson25: 1500, trial25: 800 }, offersTrial: true })).toEqual([]);
    expect(check({ prices: { lesson25: 1500, trial50: 1200 }, offersTrial: true })).toEqual([]);
    expect(
      check({ prices: { lesson25: 1500, trial25: 800 }, offersTrial: true }, professional),
    ).toEqual([{ field: 'trial25', code: 'PRICE_BELOW_MIN' }]);
    // Trial prices without a trial would be silently ignored, so they are an error.
    expect(check({ prices: { lesson25: 1500, trial25: 800 }, offersTrial: false })).toEqual([
      { field: 'trial25', code: 'PRICE_INVALID' },
    ]);
  });

  it('keeps package discounts whole and up to the maximum', () => {
    expect(
      check({ prices: { lesson25: 1500 }, discounts: { pack5: 0, pack10: 10, pack20: 30 } }),
    ).toEqual([]);
    expect(check({ prices: { lesson25: 1500 }, discounts: { pack5: 31 } })).toEqual([
      { field: 'pack5', code: 'DISCOUNT_TOO_HIGH' },
    ]);
    expect(check({ prices: { lesson25: 1500 }, discounts: { pack10: -1, pack15: 2.5 } })).toEqual([
      { field: 'pack10', code: 'DISCOUNT_INVALID' },
      { field: 'pack15', code: 'DISCOUNT_INVALID' },
    ]);
  });
});

describe('pricingFromForm', () => {
  it('turns credits into cents without floating-point drift and drops trial prices when off', () => {
    const input = pricingFromForm({
      lesson25: 19.99,
      lesson50: 35,
      offersTrial: false,
      trial25: 8,
      pack10: 10,
    });
    expect(input.prices).toEqual({
      lesson25: 1999,
      lesson50: 3500,
      trial25: undefined,
      trial50: undefined,
    });
    expect(input.discounts.pack10).toBe(10);
    expect(input.discounts.pack5).toBeUndefined();
  });

  it('treats NaN from an empty field as not set', () => {
    const input = pricingFromForm({ lesson25: Number.NaN, offersTrial: true, trial25: 8 });
    expect(input.prices.lesson25).toBeUndefined();
    expect(input.prices.trial25).toBe(800);
  });
});

describe('compact', () => {
  it('removes undefined entries', () => {
    expect(compact({ a: 1, b: undefined, c: 0 })).toEqual({ a: 1, c: 0 });
  });
});

describe('teacherSearchSchema', () => {
  it('defaults the sort and keeps valid filters', () => {
    expect(teacherSearchSchema.parse({})).toEqual({ sort: 'recommended' });
    expect(
      teacherSearchSchema.parse({
        q: ' spanish ',
        language: 'es',
        type: 'community',
        specialty: 'exam',
        speaks: 'en',
        minPrice: '5',
        maxPrice: 20,
        sort: 'priceAsc',
      }),
    ).toEqual({
      q: 'spanish',
      language: 'es',
      type: 'community',
      specialty: 'exam',
      speaks: 'en',
      minPrice: 5,
      maxPrice: 20,
      sort: 'priceAsc',
    });
  });

  it('drops junk instead of failing', () => {
    expect(
      teacherSearchSchema.parse({
        language: 'klingon',
        type: 'wizard',
        minPrice: 'abc',
        maxPrice: -4,
        sort: 'random',
        q: 'x'.repeat(500),
      }),
    ).toEqual({ sort: 'recommended' });
  });
});
