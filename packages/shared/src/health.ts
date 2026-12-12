import { z } from 'zod';

/** Result of the `health.ping` Convex query. Shared so the web page and the test agree on the shape. */
export const healthPingSchema = z.object({
  ok: z.literal(true),
  service: z.literal('videdoo'),
  time: z.number().int().nonnegative(),
});

export type HealthPing = z.infer<typeof healthPingSchema>;
