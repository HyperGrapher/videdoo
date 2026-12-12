import { z } from 'zod';
import { SPECIALTIES, TEACHER_TYPES } from '../teacher';
import { LEARNABLE_LANGUAGES } from '../user';

export const TEACHER_SORTS = ['recommended', 'priceAsc', 'priceDesc'] as const;
export type TeacherSort = (typeof TEACHER_SORTS)[number];

/** The /teachers address: unknown or malformed values are dropped instead of failing the page. */
export const teacherSearchSchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  language: z.enum(LEARNABLE_LANGUAGES).optional().catch(undefined),
  type: z.enum(TEACHER_TYPES).optional().catch(undefined),
  specialty: z.enum(SPECIALTIES).optional().catch(undefined),
  speaks: z.enum(LEARNABLE_LANGUAGES).optional().catch(undefined),
  /** In credits, as in the address; converted to cents for the query. */
  minPrice: z.coerce.number().min(0).max(100_000).optional().catch(undefined),
  maxPrice: z.coerce.number().min(0).max(100_000).optional().catch(undefined),
  sort: z.enum(TEACHER_SORTS).catch('recommended').default('recommended'),
});
export type TeacherSearchParams = z.infer<typeof teacherSearchSchema>;
