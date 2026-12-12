import { v } from 'convex/values';
import { internal } from './_generated/api';
import { internalAction, internalMutation, internalQuery } from './_generated/server';
import { presign, r2Config } from './lib/r2';

/** Files that were never attached to an application are deleted after this long. */
const ORPHAN_AFTER_MS = 24 * 60 * 60 * 1000;
const BATCH = 100;

/** Upload rows that were never attached to an application and are old enough to delete. */
export const listOrphans = internalQuery({
  args: { now: v.number() },
  handler: async (ctx, { now }) => {
    const rows = await ctx.db
      .query('uploads')
      .withIndex('by_attached_createdAt', (q) =>
        q.eq('attachedAt', undefined).lt('createdAt', now - ORPHAN_AFTER_MS),
      )
      .take(BATCH);
    return rows.map((row) => ({ _id: row._id, key: row.key }));
  },
});

export const deleteRows = internalMutation({
  args: { ids: v.array(v.id('uploads')) },
  handler: async (ctx, { ids }) => {
    for (const id of ids) await ctx.db.delete(id);
  },
});

/**
 * Daily: deletes the R2 objects of uploads nobody attached (a signed DELETE), then their rows.
 * A row stays when R2 refuses, so the next run tries again.
 */
export const cleanupOrphans = internalAction({
  args: {},
  handler: async (ctx): Promise<{ deleted: number; failed: number }> => {
    const config = r2Config();
    if (!config) return { deleted: 0, failed: 0 };
    const orphans = await ctx.runQuery(internal.uploads.listOrphans, { now: Date.now() });
    const done: (typeof orphans)[number]['_id'][] = [];
    let failed = 0;
    for (const { _id, key } of orphans) {
      try {
        const url = await presign(config, key, { method: 'DELETE', expiresSeconds: 60 });
        const response = await fetch(url, { method: 'DELETE' });
        // R2 answers 204 for an existing object and for one that was never uploaded.
        if (response.ok || response.status === 404) done.push(_id);
        else failed += 1;
      } catch {
        failed += 1;
      }
    }
    if (done.length > 0) await ctx.runMutation(internal.uploads.deleteRows, { ids: done });
    return { deleted: done.length, failed };
  },
});
