import { internalMutation } from './_generated/server';
import { getPolicy } from './lib/policy';
import { refreshTeacherStats } from './lib/teacherStats';

/**
 * The daily job: every teacher's stats and the reliability check (rolling 90 days, plan/03).
 * About 50 teachers at launch, so one pass in one mutation is fine.
 */
export const refreshAll = internalMutation({
  args: {},
  handler: async (ctx) => {
    const policy = await getPolicy(ctx);
    const now = Date.now();
    const profiles = await ctx.db.query('teacherProfiles').collect();
    for (const profile of profiles) {
      await refreshTeacherStats(ctx, profile, policy, now);
    }
    return profiles.length;
  },
});
