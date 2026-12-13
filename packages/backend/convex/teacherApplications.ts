import { ConvexError, v } from 'convex/values';
import {
  HEADLINE_MAX,
  MAX_CREDENTIALS,
  MAX_SPOKEN_LANGUAGES,
  MAX_TEACHING_LANGUAGES,
  checkUpload,
  fileExtension,
  teacherApplicationSchema,
  type UploadPurpose,
} from '@videdoo/shared';
import type { Doc } from './_generated/dataModel';
import { mutation, query, type MutationCtx, type QueryCtx } from './_generated/server';
import { requireRole } from './lib/auth';
import { publicReadUrl, r2Config, uploadUrl } from './lib/r2';
import { applicationKeyPrefix, fileLabel, isOwnApplicationKey } from './lib/teachers';
import {
  specialtyValidator,
  spokenLanguageValidator,
  teacherTypeValidator,
  teachingLanguageValidator,
} from './lib/validators';

const MAX_ABOUT_CHARS = 3000;

/** Signed upload URLs one user may ask for in 24 hours. */
export const UPLOADS_PER_DAY = 20;

const purposeValidator = v.union(
  v.literal('photo'),
  v.literal('introVideo'),
  v.literal('credential'),
);

async function findApplication(ctx: QueryCtx | MutationCtx, userId: Doc<'users'>['_id']) {
  return await ctx.db
    .query('teacherApplications')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .unique();
}

/** An applicant can edit while the application is a draft or was rejected; not while it waits or after approval. */
function assertEditable(application: Doc<'teacherApplications'> | null) {
  if (application && (application.status === 'submitted' || application.status === 'approved')) {
    throw new ConvexError({ code: 'APPLICATION_LOCKED' });
  }
}

function assertNotTeacher(user: Doc<'users'>) {
  if (user.roles.includes('teacher')) throw new ConvexError({ code: 'ALREADY_TEACHER' });
}

function safeName(fileName: string): string {
  const base = fileName.replace(/\.[^.]*$/, '');
  return (
    base
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'file'
  );
}

/** The signed-in student's own application, with preview URLs for the files they uploaded. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireRole(ctx, 'student');
    const application = await findApplication(ctx, user._id);
    if (!application) return { isTeacher: user.roles.includes('teacher'), application: null };
    const config = r2Config();
    return {
      isTeacher: user.roles.includes('teacher'),
      application: {
        _id: application._id,
        status: application.status,
        type: application.type,
        teachingLanguages: application.teachingLanguages ?? [],
        spokenLanguages: application.spokenLanguages ?? [],
        headline: application.headline ?? '',
        about: application.about ?? '',
        specialties: application.specialties ?? [],
        photoKey: application.photoKey,
        photoUrl: application.photoKey ? await publicReadUrl(config, application.photoKey) : null,
        introVideoKey: application.introVideoKey,
        introVideoUrl: application.introVideoKey
          ? await publicReadUrl(config, application.introVideoKey)
          : null,
        credentials: (application.credentialKeys ?? []).map((key) => ({
          key,
          name: fileLabel(key),
        })),
        reviewNote: application.reviewNote,
        submittedAt: application.submittedAt,
        /** Saved by the desktop app's tech check (convex/techCheck.ts). */
        techCheck: application.techCheck,
      },
    };
  },
});

/**
 * A signed URL the browser uploads one file to. R2 enforces the content type and the exact size
 * that were signed, so the limits in packages/shared hold even if the browser is modified.
 */
export const createUploadUrl = mutation({
  args: {
    purpose: purposeValidator,
    contentType: v.string(),
    size: v.number(),
    fileName: v.string(),
  },
  handler: async (ctx, { purpose, contentType, size, fileName }) => {
    const user = await requireRole(ctx, 'student');
    assertNotTeacher(user);
    assertEditable(await findApplication(ctx, user._id));

    const verdict = checkUpload(purpose as UploadPurpose, contentType, size);
    if (verdict !== 'ok') throw new ConvexError({ code: 'INVALID_UPLOAD', reason: verdict });

    const config = r2Config();
    if (!config) throw new ConvexError({ code: 'R2_NOT_CONFIGURED' });

    const since = Date.now() - 24 * 60 * 60 * 1000;
    const recent = await ctx.db
      .query('uploads')
      .withIndex('by_user_createdAt', (q) => q.eq('userId', user._id).gt('createdAt', since))
      .take(UPLOADS_PER_DAY);
    if (recent.length >= UPLOADS_PER_DAY) throw new ConvexError({ code: 'UPLOAD_LIMIT' });

    const key = `${applicationKeyPrefix(user._id, purpose)}${crypto.randomUUID()}-${safeName(fileName)}.${fileExtension(contentType)}`;
    const upload = await uploadUrl(config, key, contentType, size);
    await ctx.db.insert('uploads', { userId: user._id, key, purpose, createdAt: Date.now() });
    return { key, ...upload };
  },
});

function invalidDraft(field: string): never {
  throw new ConvexError({ code: 'INVALID_DRAFT', field });
}

/** Saves what the wizard has so far. Anything may be missing; the limits that always hold are checked. */
export const saveDraft = mutation({
  args: {
    type: v.optional(teacherTypeValidator),
    teachingLanguages: v.optional(v.array(teachingLanguageValidator)),
    spokenLanguages: v.optional(v.array(spokenLanguageValidator)),
    headline: v.optional(v.string()),
    about: v.optional(v.string()),
    specialties: v.optional(v.array(specialtyValidator)),
    photoKey: v.optional(v.string()),
    introVideoKey: v.optional(v.string()),
    credentialKeys: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, 'student');
    assertNotTeacher(user);
    const existing = await findApplication(ctx, user._id);
    assertEditable(existing);

    if (args.teachingLanguages && args.teachingLanguages.length > MAX_TEACHING_LANGUAGES) {
      invalidDraft('teachingLanguages');
    }
    if (args.spokenLanguages && args.spokenLanguages.length > MAX_SPOKEN_LANGUAGES) {
      invalidDraft('spokenLanguages');
    }
    if (args.headline !== undefined && args.headline.length > HEADLINE_MAX * 2)
      invalidDraft('headline');
    if (args.about !== undefined && args.about.length > MAX_ABOUT_CHARS) invalidDraft('about');
    if (args.credentialKeys && args.credentialKeys.length > MAX_CREDENTIALS) {
      invalidDraft('credentialKeys');
    }
    // Keys must be files this user uploaded for that purpose.
    const owns = (key: string, purpose: UploadPurpose) =>
      isOwnApplicationKey(key, user._id, purpose);
    if (args.photoKey !== undefined && !owns(args.photoKey, 'photo')) invalidDraft('photoKey');
    if (args.introVideoKey !== undefined && !owns(args.introVideoKey, 'introVideo')) {
      invalidDraft('introVideoKey');
    }
    if (args.credentialKeys?.some((key) => !owns(key, 'credential')))
      invalidDraft('credentialKeys');

    // ... and ones we really issued a URL for (the format check alone would also accept a key
    // that was never uploaded through this server).
    const keys: [string, UploadPurpose][] = [];
    if (args.photoKey !== undefined) keys.push([args.photoKey, 'photo']);
    if (args.introVideoKey !== undefined) keys.push([args.introVideoKey, 'introVideo']);
    for (const key of args.credentialKeys ?? []) keys.push([key, 'credential']);
    const rows = [];
    for (const [key, purpose] of keys) {
      const row = await ctx.db
        .query('uploads')
        .withIndex('by_key', (q) => q.eq('key', key))
        .unique();
      if (!row || row.userId !== user._id || row.purpose !== purpose) {
        invalidDraft(purpose === 'credential' ? 'credentialKeys' : `${purpose}Key`);
      }
      rows.push(row);
    }

    const now = Date.now();
    for (const row of rows) {
      if (row.attachedAt === undefined) await ctx.db.patch(row._id, { attachedAt: now });
    }
    // Editing a rejected application makes it a draft again; the reviewer's note stays visible.
    const patch = { ...args, status: 'draft' as const, updatedAt: now };
    if (existing) {
      await ctx.db.patch(existing._id, patch);
      return existing._id;
    }
    return await ctx.db.insert('teacherApplications', {
      userId: user._id,
      createdAt: now,
      ...patch,
    });
  },
});

/** Sends the application to the admin queue after checking everything again on the server. */
export const submit = mutation({
  args: {},
  handler: async (ctx) => {
    const user = await requireRole(ctx, 'student');
    assertNotTeacher(user);
    const application = await findApplication(ctx, user._id);
    if (!application) throw new ConvexError({ code: 'INCOMPLETE', fields: ['type'] });
    assertEditable(application);

    const parsed = teacherApplicationSchema.safeParse({
      type: application.type,
      teachingLanguages: application.teachingLanguages,
      spokenLanguages: application.spokenLanguages ?? [],
      headline: application.headline,
      about: application.about,
      specialties: application.specialties,
      photoKey: application.photoKey,
      introVideoKey: application.introVideoKey,
      credentialKeys: application.credentialKeys ?? [],
    });
    if (!parsed.success) {
      const fields = [...new Set(parsed.error.issues.map((issue) => String(issue.path[0])))];
      throw new ConvexError({ code: 'INCOMPLETE', fields });
    }

    const now = Date.now();
    await ctx.db.patch(application._id, {
      // A professional's credentials are not needed for a community application.
      credentialKeys: parsed.data.type === 'professional' ? parsed.data.credentialKeys : [],
      status: 'submitted',
      submittedAt: now,
      reviewNote: undefined,
      reviewedAt: undefined,
      reviewedBy: undefined,
      updatedAt: now,
    });
  },
});
