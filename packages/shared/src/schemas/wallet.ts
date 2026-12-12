import { z } from 'zod';

/** The simulated checkout form: how many credits to buy, and the development-only failure switch. */
export const topUpRequestSchema = z.object({
  credits: z.number().positive().finite(),
  simulateFailure: z.boolean(),
});

export type TopUpRequestInput = z.infer<typeof topUpRequestSchema>;
