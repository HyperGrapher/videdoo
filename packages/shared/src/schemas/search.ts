import { z } from 'zod';

/** The top-bar search box. Empty queries are not submitted. */
export const searchSchema = z.object({
  query: z.string().trim().min(1).max(100),
});

export type SearchInput = z.infer<typeof searchSchema>;
