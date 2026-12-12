import { v } from 'convex/values';
import { validateCommissionRates } from '@videdoo/shared';
import { mutation, query } from './_generated/server';
import { requireRole } from './lib/auth';
import { lessonError } from './lib/lessonOps';
import { commissionRatesValidator } from './lib/validators';

const MAX_NAME = 80;

/** Commission campaigns, newest first (admin). */
export const list = query({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, 'admin');
    const rows = await ctx.db.query('commissionCampaigns').order('desc').take(100);
    return rows;
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    startsAt: v.number(),
    endsAt: v.number(),
    teacherRegisteredWithinDays: v.optional(v.number()),
    studentRegisteredWithinDays: v.optional(v.number()),
    rates: commissionRatesValidator,
  },
  handler: async (ctx, args) => {
    const admin = await requireRole(ctx, 'admin');
    const name = args.name.trim();
    if (name.length < 1 || name.length > MAX_NAME) throw lessonError('INVALID_NAME');
    if (
      !Number.isFinite(args.startsAt) ||
      !Number.isFinite(args.endsAt) ||
      args.endsAt <= args.startsAt
    ) {
      throw lessonError('INVALID_RANGE');
    }
    const days = [args.teacherRegisteredWithinDays, args.studentRegisteredWithinDays];
    if (days.every((d) => d === undefined)) throw lessonError('NO_ELIGIBILITY');
    if (days.some((d) => d !== undefined && (!Number.isInteger(d) || d < 1 || d > 3650))) {
      throw lessonError('INVALID_ELIGIBILITY');
    }
    if (!validateCommissionRates(args.rates)) throw lessonError('INVALID_RATES');

    const id = await ctx.db.insert('commissionCampaigns', {
      name,
      startsAt: args.startsAt,
      endsAt: args.endsAt,
      eligibility: {
        ...(args.teacherRegisteredWithinDays !== undefined
          ? { teacherRegisteredWithinDays: args.teacherRegisteredWithinDays }
          : {}),
        ...(args.studentRegisteredWithinDays !== undefined
          ? { studentRegisteredWithinDays: args.studentRegisteredWithinDays }
          : {}),
      },
      rates: args.rates,
      active: true,
      createdAt: Date.now(),
    });
    await ctx.db.insert('auditLog', {
      actorId: admin._id,
      action: 'commissionCampaign.create',
      target: `commissionCampaigns:${id}`,
      createdAt: Date.now(),
    });
    return id;
  },
});

export const setActive = mutation({
  args: { campaignId: v.id('commissionCampaigns'), active: v.boolean() },
  handler: async (ctx, { campaignId, active }) => {
    const admin = await requireRole(ctx, 'admin');
    const campaign = await ctx.db.get(campaignId);
    if (!campaign) throw lessonError('NOT_FOUND');
    await ctx.db.patch(campaignId, { active });
    await ctx.db.insert('auditLog', {
      actorId: admin._id,
      action: active ? 'commissionCampaign.activate' : 'commissionCampaign.deactivate',
      target: `commissionCampaigns:${campaignId}`,
      createdAt: Date.now(),
    });
  },
});
