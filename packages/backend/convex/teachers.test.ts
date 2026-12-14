/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { r2Config, uploadUrl } from './lib/r2';
import schema from './schema';

const modules = import.meta.glob(['./**/*.*s', '!./**/*.test.ts']);

const syncArgs = { uiLanguage: 'en', timeZone: 'Europe/Istanbul', confirmed18: true } as const;
const applicant = { subject: 'user_ada', email: 'ada@example.com', name: 'Ada Yilmaz' };
const adminId = { subject: 'user_admin', email: 'admin@example.com', name: 'Admin' };
const other = { subject: 'user_other', email: 'other@example.com', name: 'Other' };

const R2_ENV = {
  R2_ACCOUNT_ID: 'acct123',
  R2_ACCESS_KEY_ID: 'AKIATEST',
  R2_SECRET_ACCESS_KEY: 'secret-for-tests',
  R2_BUCKET: 'test-bucket',
};

beforeEach(() => {
  for (const [name, value] of Object.entries(R2_ENV)) vi.stubEnv(name, value);
});
afterEach(() => vi.unstubAllEnvs());

async function code(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return (error as { data?: { code?: string } }).data?.code ?? String(error);
  }
  return 'no error';
}

async function setup() {
  const t = convexTest(schema, modules);
  const ada = t.withIdentity(applicant);
  const admin = t.withIdentity(adminId);
  await ada.mutation(api.users.syncMe, syncArgs);
  await admin.mutation(api.users.syncMe, syncArgs);
  await t.run(async (ctx) => {
    const user = await ctx.db
      .query('users')
      .filter((q) => q.eq(q.field('email'), adminId.email))
      .unique();
    await ctx.db.patch(user!._id, { roles: ['student', 'admin'] });
  });
  return { t, ada, admin };
}

type Client = Awaited<ReturnType<typeof setup>>['ada'];

/** Uploads are not exercised here (R2 checks them); this asks for the key the way the wizard does. */
async function keyFor(as: Client, purpose: 'photo' | 'introVideo' | 'credential') {
  const type =
    purpose === 'introVideo'
      ? 'video/mp4'
      : purpose === 'credential'
        ? 'application/pdf'
        : 'image/jpeg';
  const { key } = await as.mutation(api.teacherApplications.createUploadUrl, {
    purpose,
    contentType: type,
    size: 1000,
    fileName: 'My File.PNG',
  });
  return key;
}

const about = Array.from({ length: 70 }, (_, i) => `word${i}`).join(' ');

async function fillApplication(as: Client, type: 'community' | 'professional' = 'community') {
  const photoKey = await keyFor(as, 'photo');
  const introVideoKey = await keyFor(as, 'introVideo');
  const credentialKeys = type === 'professional' ? [await keyFor(as, 'credential')] : [];
  await as.mutation(api.teacherApplications.saveDraft, {
    type,
    teachingLanguages: [{ code: 'tr', level: 'native' }],
    spokenLanguages: [{ code: 'en', level: 'C1' }],
    headline: 'Friendly Turkish for travellers',
    about,
    specialties: ['conversation'],
    photoKey,
    introVideoKey,
    credentialKeys,
  });
}

async function approved(type: 'community' | 'professional' = 'community') {
  const s = await setup();
  await fillApplication(s.ada, type);
  await s.ada.mutation(api.teacherApplications.submit, {});
  const [row] = await s.admin.query(api.adminApplications.list, { status: 'submitted' });
  await s.admin.mutation(api.adminApplications.approve, {
    applicationId: row!._id as Id<'teacherApplications'>,
  });
  return s;
}

describe('r2 signing', () => {
  it('reads the settings and reports missing ones as null', () => {
    expect(r2Config(R2_ENV)?.bucket).toBe('test-bucket');
    expect(r2Config({ ...R2_ENV, R2_BUCKET: undefined })).toBeNull();
  });

  it('signs the content type and the exact size into the upload URL', async () => {
    const config = r2Config(R2_ENV)!;
    const upload = await uploadUrl(config, 'a/b c.png', 'image/png', 1234);
    expect(upload.url).toContain('acct123.r2.cloudflarestorage.com/test-bucket/a/b%20c.png');
    expect(upload.url).toContain('X-Amz-Signature=');
    expect(upload.headers).toEqual({ 'Content-Type': 'image/png', 'Content-Length': '1234' });
  });
});

describe('teacherApplications', () => {
  it('has no application until one is saved', async () => {
    const { ada } = await setup();
    expect(await ada.query(api.teacherApplications.mine, {})).toEqual({
      isTeacher: false,
      application: null,
    });
  });

  it('creates an upload URL under the applicant prefix and refuses bad files', async () => {
    const { ada } = await setup();
    const key = await keyFor(ada, 'photo');
    expect(key).toMatch(/^teacher-applications\/[^/]+\/photo\/[0-9a-f-]{36}-my-file\.jpg$/);
    const bad = (contentType: string, size: number) =>
      code(
        ada.mutation(api.teacherApplications.createUploadUrl, {
          purpose: 'photo',
          contentType,
          size,
          fileName: 'x',
        }),
      );
    expect(await bad('application/pdf', 100)).toBe('INVALID_UPLOAD');
    expect(await bad('image/jpeg', 6 * 1024 * 1024)).toBe('INVALID_UPLOAD');
    expect(await bad('image/jpeg', 0)).toBe('INVALID_UPLOAD');
  });

  it('says so when R2 is not configured', async () => {
    const { ada } = await setup();
    vi.stubEnv('R2_BUCKET', '');
    expect(
      await code(
        ada.mutation(api.teacherApplications.createUploadUrl, {
          purpose: 'photo',
          contentType: 'image/png',
          size: 10,
          fileName: 'a',
        }),
      ),
    ).toBe('R2_NOT_CONFIGURED');
  });

  it('needs a signed-in account', async () => {
    const t = convexTest(schema, modules);
    expect(await code(t.query(api.teacherApplications.mine, {}))).toBe('UNAUTHENTICATED');
  });

  it('refuses file keys that belong to someone else or to another purpose', async () => {
    const { t, ada } = await setup();
    const bob = t.withIdentity(other);
    await bob.mutation(api.users.syncMe, syncArgs);
    const bobsPhoto = await keyFor(bob, 'photo');
    expect(
      await code(ada.mutation(api.teacherApplications.saveDraft, { photoKey: bobsPhoto })),
    ).toBe('INVALID_DRAFT');
    const ownVideo = await keyFor(ada, 'introVideo');
    expect(
      await code(ada.mutation(api.teacherApplications.saveDraft, { photoKey: ownVideo })),
    ).toBe('INVALID_DRAFT');
    expect(
      await code(ada.mutation(api.teacherApplications.saveDraft, { credentialKeys: [ownVideo] })),
    ).toBe('INVALID_DRAFT');
  });

  it('refuses keys that climb out of the owner folder or are not in the issued format', async () => {
    const { t, ada } = await setup();
    const bob = t.withIdentity(other);
    await bob.mutation(api.users.syncMe, syncArgs);
    const bobsPhoto = await keyFor(bob, 'photo');
    const own = await keyFor(ada, 'photo');
    const [, adaId, , file = ''] = own.split('/');
    const bobId = bobsPhoto.split('/')[1];
    const bad = [
      `teacher-applications/${adaId}/photo/../../${bobId}/photo/${bobsPhoto.split('/')[3]}`,
      `teacher-applications/${adaId}/photo/../../../probe/x.jpg`,
      `teacher-applications/${adaId}/photo/./${file}`,
      `teacher-applications/${adaId}/photo//${file}`,
      `teacher-applications/${adaId}/photo/${file}/..`,
      `teacher-applications/${adaId}/photo/not-a-uuid.jpg`,
      `teacher-applications/${adaId}/photo/${file.replace(/\.jpg$/, '.exe')}`,
      `teacher-applications/${bobId}/photo/${file}`,
      `teacher-applications/${adaId}/introVideo/${file}`,
    ];
    for (const photoKey of bad) {
      expect(await code(ada.mutation(api.teacherApplications.saveDraft, { photoKey }))).toBe(
        'INVALID_DRAFT',
      );
    }
    // The key the server issued is still accepted.
    await ada.mutation(api.teacherApplications.saveDraft, { photoKey: own });
  });

  it('refuses a well-formed key that this server never issued', async () => {
    const { ada } = await setup();
    const own = await keyFor(ada, 'photo');
    const [prefix, userId, purpose] = own.split('/');
    const forged = `${prefix}/${userId}/${purpose}/${crypto.randomUUID()}-forged.jpg`;
    expect(await code(ada.mutation(api.teacherApplications.saveDraft, { photoKey: forged }))).toBe(
      'INVALID_DRAFT',
    );
  });

  it('allows 20 upload URLs a day and a new day starts the count again', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-12T10:00:00Z'));
      const { ada } = await setup();
      for (let i = 0; i < 20; i += 1) await keyFor(ada, 'photo');
      expect(await code(keyFor(ada, 'photo'))).toBe('UPLOAD_LIMIT');
      vi.setSystemTime(new Date('2026-12-13T10:01:00Z'));
      await keyFor(ada, 'photo');
    } finally {
      vi.useRealTimers();
    }
  });

  it('marks saved files as attached and deletes only the old unattached ones', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      vi.setSystemTime(new Date('2026-12-12T10:00:00Z'));
      const { t, ada } = await setup();
      const kept = await keyFor(ada, 'photo');
      const dropped = await keyFor(ada, 'introVideo');
      await ada.mutation(api.teacherApplications.saveDraft, { photoKey: kept });

      // Not old enough yet.
      expect(await t.action(internal.uploads.cleanupOrphans, {})).toEqual({
        deleted: 0,
        failed: 0,
      });

      vi.setSystemTime(new Date('2026-12-14T10:00:00Z'));
      expect(await t.action(internal.uploads.cleanupOrphans, {})).toEqual({
        deleted: 1,
        failed: 0,
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
      expect(init.method).toBe('DELETE');
      expect(url).toContain(dropped);

      const rows = await t.run((ctx) => ctx.db.query('uploads').collect());
      expect(rows.map((row) => row.key)).toEqual([kept]);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it('keeps a row when R2 refuses the delete, so the next run tries again', async () => {
    const { t, ada } = await setup();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 500 })),
    );
    try {
      // Two days after the upload, whatever the clock says today (the upload row takes its time
      // from the real clock, so fixed dates would stop working once they are less than a day away).
      const uploadedAt = Date.now();
      await keyFor(ada, 'photo');
      vi.setSystemTime(uploadedAt + 2 * 24 * 60 * 60 * 1000);
      expect(await t.action(internal.uploads.cleanupOrphans, {})).toEqual({
        deleted: 0,
        failed: 1,
      });
      expect(await t.run((ctx) => ctx.db.query('uploads').collect())).toHaveLength(1);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it('keeps list sizes within the limits', async () => {
    const { ada } = await setup();
    expect(
      await code(
        ada.mutation(api.teacherApplications.saveDraft, {
          teachingLanguages: [
            { code: 'tr', level: 'native' },
            { code: 'en', level: 'C2' },
            { code: 'de', level: 'C2' },
            { code: 'fr', level: 'C2' },
          ],
        }),
      ),
    ).toBe('INVALID_DRAFT');
  });

  it('saves a draft in pieces and shows it back', async () => {
    const { ada } = await setup();
    await ada.mutation(api.teacherApplications.saveDraft, { type: 'community' });
    await ada.mutation(api.teacherApplications.saveDraft, {
      headline: 'A headline that is long enough',
    });
    const { application } = await ada.query(api.teacherApplications.mine, {});
    expect(application).toMatchObject({
      status: 'draft',
      type: 'community',
      headline: 'A headline that is long enough',
    });
  });

  it('refuses to submit an incomplete application and names the fields', async () => {
    const { ada } = await setup();
    await ada.mutation(api.teacherApplications.saveDraft, { type: 'community', headline: 'short' });
    try {
      await ada.mutation(api.teacherApplications.submit, {});
      expect.unreachable();
    } catch (error) {
      const data = (error as { data: { code: string; fields: string[] } }).data;
      expect(data.code).toBe('INCOMPLETE');
      expect(data.fields).toEqual(
        expect.arrayContaining(['headline', 'about', 'photoKey', 'introVideoKey']),
      );
    }
  });

  it('requires a credential from a professional but not from a community teacher', async () => {
    const { ada } = await setup();
    const photoKey = await keyFor(ada, 'photo');
    const introVideoKey = await keyFor(ada, 'introVideo');
    await ada.mutation(api.teacherApplications.saveDraft, {
      type: 'professional',
      teachingLanguages: [{ code: 'tr', level: 'native' }],
      headline: 'Certified Turkish teacher',
      about,
      specialties: ['exam'],
      photoKey,
      introVideoKey,
    });
    expect(await code(ada.mutation(api.teacherApplications.submit, {}))).toBe('INCOMPLETE');
    await ada.mutation(api.teacherApplications.saveDraft, {
      credentialKeys: [await keyFor(ada, 'credential')],
    });
    expect(await code(ada.mutation(api.teacherApplications.submit, {}))).toBe('no error');
  });

  it('locks the application while it waits for review', async () => {
    const { ada } = await setup();
    await fillApplication(ada);
    await ada.mutation(api.teacherApplications.submit, {});
    expect(
      await code(
        ada.mutation(api.teacherApplications.saveDraft, { headline: 'Changed my mind later' }),
      ),
    ).toBe('APPLICATION_LOCKED');
    expect(await code(ada.mutation(api.teacherApplications.submit, {}))).toBe('APPLICATION_LOCKED');
    expect(
      await code(
        ada.mutation(api.teacherApplications.createUploadUrl, {
          purpose: 'photo',
          contentType: 'image/png',
          size: 10,
          fileName: 'a',
        }),
      ),
    ).toBe('APPLICATION_LOCKED');
  });
});

describe('adminApplications', () => {
  it('is for admins only', async () => {
    const { ada } = await setup();
    expect(await code(ada.query(api.adminApplications.list, { status: 'submitted' }))).toBe(
      'FORBIDDEN',
    );
  });

  it('lists the oldest submission first', async () => {
    const { t, ada, admin } = await setup();
    const bob = t.withIdentity(other);
    await bob.mutation(api.users.syncMe, syncArgs);
    await fillApplication(bob);
    await bob.mutation(api.teacherApplications.submit, {});
    await fillApplication(ada);
    await ada.mutation(api.teacherApplications.submit, {});
    const rows = await admin.query(api.adminApplications.list, { status: 'submitted' });
    expect(rows.map((r) => r.displayName)).toEqual(['Other', 'Ada Yilmaz']);
  });

  it('shows private credential links only to the reviewer', async () => {
    const { ada, admin } = await setup();
    await fillApplication(ada, 'professional');
    await ada.mutation(api.teacherApplications.submit, {});
    const [row] = await admin.query(api.adminApplications.list, { status: 'submitted' });
    const detail = await admin.query(api.adminApplications.get, { applicationId: row!._id });
    expect(detail?.credentials).toHaveLength(1);
    expect(detail?.credentials[0]?.url).toContain('X-Amz-Signature=');
    expect(detail?.email).toBe('ada@example.com');
    expect(await admin.query(api.adminApplications.get, { applicationId: 'not-an-id' })).toBeNull();
  });

  it('approves: creates the profile, gives the teacher role and writes the audit log', async () => {
    const { t, ada } = await approved();
    const me = await ada.query(api.teacherApplications.mine, {});
    expect(me.isTeacher).toBe(true);
    expect(me.application?.status).toBe('approved');
    await t.run(async (ctx) => {
      const profile = await ctx.db.query('teacherProfiles').unique();
      expect(profile).toMatchObject({
        type: 'community',
        listed: false,
        visible: true,
        prices: {},
        timeZone: 'Europe/Istanbul',
        searchText: expect.stringContaining('Friendly Turkish'),
      });
      const audit = await ctx.db.query('auditLog').collect();
      expect(audit.map((a) => a.action)).toEqual(['teacherApplication.approve']);
    });
  });

  it('does not approve a suspended applicant', async () => {
    const { t, ada, admin } = await setup();
    await fillApplication(ada, 'community');
    await ada.mutation(api.teacherApplications.submit, {});
    const [row] = await admin.query(api.adminApplications.list, { status: 'submitted' });
    await t.run(async (ctx) => {
      const account = await ctx.db
        .query('users')
        .filter((q) => q.eq(q.field('email'), applicant.email))
        .unique();
      await ctx.db.patch(account!._id, { status: 'suspended' });
    });
    expect(
      await code(
        admin.mutation(api.adminApplications.approve, {
          applicationId: row!._id as Id<'teacherApplications'>,
        }),
      ),
    ).toBe('APPLICANT_INACTIVE');
    expect(await t.run((ctx) => ctx.db.query('teacherProfiles').collect())).toHaveLength(0);
  });

  it('hides a teacher whose account is suspended from search and the profile page', async () => {
    const { t, ada, admin } = await approved();
    const priced = { lesson25: 800 };
    await ada.mutation(api.teachers.updatePricing, {
      prices: priced,
      packageDiscounts: {},
      offersTrial: false,
    });
    const found = await t.query(api.teachers.search, {});
    expect(found.total).toBe(1);
    const profileId = found.items[0]!._id;
    expect(await t.query(api.teachers.get, { teacherId: profileId })).not.toBeNull();

    await t.run(async (ctx) => {
      const owner = await ctx.db
        .query('users')
        .filter((q) => q.eq(q.field('email'), applicant.email))
        .unique();
      await ctx.db.patch(owner!._id, { status: 'suspended' });
    });
    expect(await t.query(api.teachers.search, {})).toEqual({ items: [], total: 0 });
    expect(await t.query(api.teachers.get, { teacherId: profileId })).toBeNull();
    void admin;
  });

  it('cannot approve or reject the same application twice', async () => {
    const { admin } = await approved();
    const [row] = await admin.query(api.adminApplications.list, { status: 'approved' });
    const applicationId = row!._id as Id<'teacherApplications'>;
    expect(await code(admin.mutation(api.adminApplications.approve, { applicationId }))).toBe(
      'NOT_SUBMITTED',
    );
    expect(
      await code(admin.mutation(api.adminApplications.reject, { applicationId, reason: 'late' })),
    ).toBe('NOT_SUBMITTED');
  });

  it('rejects with a reason the applicant sees, then lets them edit and resubmit', async () => {
    const { t, ada, admin } = await setup();
    await fillApplication(ada);
    await ada.mutation(api.teacherApplications.submit, {});
    const [row] = await admin.query(api.adminApplications.list, { status: 'submitted' });
    const applicationId = row!._id as Id<'teacherApplications'>;
    expect(
      await code(admin.mutation(api.adminApplications.reject, { applicationId, reason: '  ' })),
    ).toBe('INVALID_REASON');
    await admin.mutation(api.adminApplications.reject, {
      applicationId,
      reason: 'Please use a clearer photo.',
    });
    const { application } = await ada.query(api.teacherApplications.mine, {});
    expect(application).toMatchObject({
      status: 'rejected',
      reviewNote: 'Please use a clearer photo.',
    });

    await ada.mutation(api.teacherApplications.saveDraft, { photoKey: await keyFor(ada, 'photo') });
    expect((await ada.query(api.teacherApplications.mine, {})).application?.status).toBe('draft');
    await ada.mutation(api.teacherApplications.submit, {});
    const resubmitted = (await ada.query(api.teacherApplications.mine, {})).application;
    expect(resubmitted?.status).toBe('submitted');
    expect(resubmitted?.reviewNote).toBeUndefined();
    await t.run(async (ctx) => {
      expect((await ctx.db.query('auditLog').collect()).map((a) => a.action)).toEqual([
        'teacherApplication.reject',
      ]);
    });
  });

  it('refuses a teacher to apply again', async () => {
    const { ada } = await approved();
    expect(
      await code(ada.mutation(api.teacherApplications.saveDraft, { type: 'professional' })),
    ).toBe('ALREADY_TEACHER');
  });
});

describe('teachers.updatePricing', () => {
  const prices = { lesson25: 800, lesson50: 1500 };

  it('is for teachers only', async () => {
    const { ada } = await setup();
    expect(
      await code(
        ada.mutation(api.teachers.updatePricing, {
          prices,
          packageDiscounts: {},
          offersTrial: false,
        }),
      ),
    ).toBe('FORBIDDEN');
  });

  it('lists the teacher after the first regular price is set', async () => {
    const { ada } = await approved();
    expect((await ada.query(api.teachers.search, {})).items).toHaveLength(0);
    await ada.mutation(api.teachers.updatePricing, {
      prices,
      packageDiscounts: { pack5: 5 },
      offersTrial: false,
    });
    expect(await ada.query(api.teachers.mine, {})).toMatchObject({
      listed: true,
      prices,
      packageDiscounts: { pack5: 5 },
    });
    expect((await ada.query(api.teachers.search, {})).items).toHaveLength(1);
  });

  it('refuses prices outside the limits with the reasons', async () => {
    const { ada } = await approved();
    try {
      await ada.mutation(api.teachers.updatePricing, {
        prices: { lesson25: 1 },
        packageDiscounts: { pack5: 90 },
        offersTrial: false,
      });
      expect.unreachable();
    } catch (error) {
      const data = (error as { data: { code: string; issues: { field: string; code: string }[] } })
        .data;
      expect(data.code).toBe('INVALID_PRICING');
      expect(data.issues).toEqual(
        expect.arrayContaining([
          { field: 'lesson25', code: 'PRICE_BELOW_MIN' },
          { field: 'pack5', code: 'DISCOUNT_TOO_HIGH' },
        ]),
      );
    }
  });

  it('needs a regular price, and refuses trial prices when no trial is offered', async () => {
    const { ada } = await approved();
    expect(
      await code(
        ada.mutation(api.teachers.updatePricing, {
          prices: {},
          packageDiscounts: {},
          offersTrial: false,
        }),
      ),
    ).toBe('INVALID_PRICING');
    expect(
      await code(
        ada.mutation(api.teachers.updatePricing, {
          prices: { lesson50: 1500, trial25: 300 },
          packageDiscounts: {},
          offersTrial: false,
        }),
      ),
    ).toBe('INVALID_PRICING');
    await ada.mutation(api.teachers.updatePricing, {
      prices: { lesson50: 1500, trial25: 500 },
      packageDiscounts: {},
      offersTrial: true,
    });
    expect((await ada.query(api.teachers.mine, {}))?.prices).toEqual({
      lesson50: 1500,
      trial25: 500,
    });
  });
});

describe('teachers.search and teachers.get', () => {
  async function marketplace() {
    const s = await approved();
    await s.ada.mutation(api.teachers.updatePricing, {
      prices: { lesson25: 800, lesson50: 1500 },
      packageDiscounts: {},
      offersTrial: false,
    });
    // A second teacher: professional, German, more expensive.
    const bob = s.t.withIdentity(other);
    await bob.mutation(api.users.syncMe, syncArgs);
    await bob.mutation(api.teacherApplications.saveDraft, {
      type: 'professional',
      teachingLanguages: [{ code: 'de', level: 'native' }],
      spokenLanguages: [{ code: 'en', level: 'C2' }],
      headline: 'Exam preparation for German',
      about,
      specialties: ['exam'],
      photoKey: await keyFor(bob, 'photo'),
      introVideoKey: await keyFor(bob, 'introVideo'),
      credentialKeys: [await keyFor(bob, 'credential')],
    });
    await bob.mutation(api.teacherApplications.submit, {});
    const [row] = await s.admin.query(api.adminApplications.list, { status: 'submitted' });
    await s.admin.mutation(api.adminApplications.approve, {
      applicationId: row!._id as Id<'teacherApplications'>,
    });
    await bob.mutation(api.teachers.updatePricing, {
      prices: { lesson25: 2000, lesson50: 3500 },
      packageDiscounts: {},
      offersTrial: false,
    });
    return { ...s, bob };
  }

  it('is open to signed-out visitors and shows no private data', async () => {
    const { t } = await marketplace();
    const { items, total } = await t.query(api.teachers.search, {});
    expect(total).toBe(2);
    expect(JSON.stringify(items)).not.toContain('@example.com');
    expect(items[0]).toHaveProperty('photoUrl');
    expect(items[0]?.introVideoUrl).toContain('X-Amz-Signature=');
    // Newest first until the ranking arrives (M13).
    expect(items.map((i) => i.displayName)).toEqual(['Other', 'Ada Yilmaz']);
  });

  it('filters by language, type, specialty and spoken language', async () => {
    const { t } = await marketplace();
    const names = async (args: Parameters<typeof t.query<typeof api.teachers.search>>[1]) =>
      (await t.query(api.teachers.search, args)).items.map((i) => i.displayName);
    expect(await names({ language: 'de' })).toEqual(['Other']);
    expect(await names({ language: 'tr' })).toEqual(['Ada Yilmaz']);
    expect(await names({ type: 'professional' })).toEqual(['Other']);
    expect(await names({ specialty: 'conversation' })).toEqual(['Ada Yilmaz']);
    expect(await names({ speaks: 'en' })).toEqual(['Other', 'Ada Yilmaz']);
    expect(await names({ speaks: 'fr' })).toEqual([]);
  });

  it('filters by price range and sorts by price', async () => {
    const { t } = await marketplace();
    const names = async (args: Parameters<typeof t.query<typeof api.teachers.search>>[1]) =>
      (await t.query(api.teachers.search, args)).items.map((i) => i.displayName);
    expect(await names({ maxPriceCents: 1000 })).toEqual(['Ada Yilmaz']);
    expect(await names({ minPriceCents: 1000 })).toEqual(['Other']);
    expect(await names({ sort: 'priceAsc' })).toEqual(['Ada Yilmaz', 'Other']);
    expect(await names({ sort: 'priceDesc' })).toEqual(['Other', 'Ada Yilmaz']);
  });

  it('finds teachers by text in the headline and about', async () => {
    const { t } = await marketplace();
    const found = await t.query(api.teachers.search, { q: 'Exam' });
    expect(found.items.map((i) => i.displayName)).toEqual(['Other']);
    expect((await t.query(api.teachers.search, { q: 'zzzz' })).items).toEqual([]);
  });

  it('hides a teacher who is not visible', async () => {
    const { t } = await marketplace();
    await t.run(async (ctx) => {
      const profile = (await ctx.db.query('teacherProfiles').collect())[0]!;
      await ctx.db.patch(profile._id, { listed: false });
    });
    expect((await t.query(api.teachers.search, {})).total).toBe(1);
  });

  it('shows the full public profile, and nothing for unlisted or unknown ids', async () => {
    const { t, ada } = await marketplace();
    const [card] = (await t.query(api.teachers.search, { language: 'tr' })).items;
    const profile = await t.query(api.teachers.get, { teacherId: card!._id });
    expect(profile).toMatchObject({ displayName: 'Ada Yilmaz', about, fromPriceCents: 800 });
    expect(profile?.introVideoUrl).toContain('X-Amz-Signature=');
    expect(JSON.stringify(profile)).not.toContain('@example.com');
    expect(await t.query(api.teachers.get, { teacherId: 'nope' })).toBeNull();

    await t.run(async (ctx) => {
      const p = await ctx.db.query('teacherProfiles').first();
      await ctx.db.patch(p!._id, { listed: false });
    });
    await ada.query(api.teachers.mine, {});
    expect(await t.query(api.teachers.get, { teacherId: card!._id })).toBeNull();
  });

  it('gives the same photo URL all day so browsers can cache it', async () => {
    const { t } = await marketplace();
    const a = (await t.query(api.teachers.search, {})).items[0]!.photoUrl;
    const b = (await t.query(api.teachers.search, {})).items[0]!.photoUrl;
    expect(a).toBe(b);
    expect(a).toContain('X-Amz-Expires');
  });
});
