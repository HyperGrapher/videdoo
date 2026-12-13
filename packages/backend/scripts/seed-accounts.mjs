// Demo accounts you can sign in with: one student (with credits), one approved teacher (profile,
// prices and weekly hours) and one admin. They are real users on the Clerk instance in the
// monorepo-root .env.local and matching users on the Convex deployment there.
//
//   pnpm seed:accounts          creates them, or resets their password and data (safe to run again)
//   pnpm seed:accounts:clear    removes them from Clerk and Convex
//
// Needs CLERK_SECRET_KEY, VITE_CONVEX_URL and CONVEX_DEPLOY_KEY, and DEV_TOOLS=on on the Convex
// deployment. It refuses to run against a Clerk production key. The password is the same for all
// three (a development password, shown below); set DEMO_PASSWORD to choose another.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ConvexHttpClient } from 'convex/browser';

const rootEnv = fileURLToPath(new URL('../../../.env.local', import.meta.url));
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const mode = process.argv[2] ?? 'seed';
if (mode !== 'seed' && mode !== 'clear') {
  console.error('Usage: seed-accounts.mjs [seed|clear]');
  process.exit(1);
}
const url = process.env.VITE_CONVEX_URL;
const deployKey = process.env.CONVEX_DEPLOY_KEY;
const clerkKey = process.env.CLERK_SECRET_KEY;
if (!url || !deployKey || !clerkKey) {
  console.error('Set VITE_CONVEX_URL, CONVEX_DEPLOY_KEY and CLERK_SECRET_KEY (root .env.local).');
  process.exit(1);
}
if (clerkKey.startsWith('sk_live_')) {
  console.error(
    'This is a Clerk production key. Demo accounts are for a development instance only.',
  );
  process.exit(1);
}

const PASSWORD = process.env.DEMO_PASSWORD || 'Demo-Videdoo-2026!';
// `+clerk_test` is a Clerk test address (no mail is sent, code 424242 always works) and
// delivered+…@resend.dev is a Resend test inbox, so notification e-mails count as delivered.
const ACCOUNTS = {
  student: { email: 'delivered+demo-student+clerk_test@resend.dev', first: 'Ela', last: 'Demo' },
  teacher: { email: 'delivered+demo-teacher+clerk_test@resend.dev', first: 'Teo', last: 'Demo' },
  admin: { email: 'delivered+demo-admin+clerk_test@resend.dev', first: 'Ada', last: 'Demo' },
};

const client = new ConvexHttpClient(url, { logger: false });
// Not in the public types, but how `convex run` itself calls internal functions.
client.setAdminAuth(deployKey);
const mutate = (name, args = {}) => client.mutation(name, args);

async function clerk(path, init = {}) {
  const response = await fetch(`https://api.clerk.com/v1${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${clerkKey}`,
      'Content-Type': 'application/json',
      ...init.headers,
    },
  });
  if (!response.ok && response.status !== 404) {
    throw new Error(`Clerk ${init.method ?? 'GET'} ${path} failed: ${response.status}`);
  }
  return response;
}

const findClerkUser = async (email) =>
  (await (await clerk(`/users?email_address=${encodeURIComponent(email)}`)).json())[0] ?? null;

console.log(`Convex: ${new URL(url).hostname}`);

if (mode === 'clear') {
  for (const { email } of Object.values(ACCOUNTS)) {
    const user = await findClerkUser(email);
    if (!user) continue;
    await mutate('devTools:deleteUser', { clerkId: user.id });
    await clerk(`/users/${user.id}`, { method: 'DELETE' });
    console.log(`Removed ${email}`);
  }
  process.exit(0);
}

/** Creates the Clerk user, or resets the password of the one that is there. Returns its id. */
async function ensureClerkUser({ email, first, last }) {
  const existing = await findClerkUser(email);
  if (existing) {
    await clerk(`/users/${existing.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ password: PASSWORD, skip_password_checks: true }),
    });
    return existing.id;
  }
  const created = await clerk('/users', {
    method: 'POST',
    body: JSON.stringify({
      email_address: [email],
      first_name: first,
      last_name: last,
      password: PASSWORD,
      skip_password_checks: true,
      // The sign-up page stores the 18+ checkbox here; the app reads it in users.syncMe.
      unsafe_metadata: { over18: true },
    }),
  });
  return (await created.json()).id;
}

const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();
const common = (clerkId, { email, first, last }, uiLanguage, timeZone) => ({
  clerkId,
  email,
  displayName: `${first} ${last}`,
  timeZone,
  uiLanguage,
  createdAt: now - 30 * DAY,
});

// The teacher's files (a small placeholder video and an SVG avatar) go to R2 when it is configured.
async function upload(key, contentType, body) {
  const target = await mutate('seed:signedPut', { key, contentType, size: body.length });
  if (!target) return false;
  const response = await fetch(target.url, { method: 'PUT', headers: target.headers, body });
  if (!response.ok) throw new Error(`Upload of ${key} failed: ${response.status}`);
  return true;
}
const VIDEO_KEY = 'seed/intro-placeholder.mp4';
const PHOTO_KEY = 'seed/avatars/demo-teacher.svg';
const filesOk = await upload(
  VIDEO_KEY,
  'video/mp4',
  readFileSync(fileURLToPath(new URL('./seed-assets/intro-placeholder.mp4', import.meta.url))),
);
if (filesOk) {
  await upload(
    PHOTO_KEY,
    'image/svg+xml',
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256" role="img" aria-label="Teo Demo"><rect width="256" height="256" fill="hsl(215 45% 38%)"/><text x="50%" y="54%" font-family="Arial, sans-serif" font-size="104" font-weight="700" fill="white" text-anchor="middle" dominant-baseline="middle">TD</text></svg>',
    ),
  );
} else {
  console.warn('R2 is not configured here: the teacher photo and video will not load.');
}

const ids = {};
for (const [key, account] of Object.entries(ACCOUNTS)) ids[key] = await ensureClerkUser(account);

await mutate('seed:upsertStudent', {
  ...common(ids.student, ACCOUNTS.student, 'en', 'Europe/Istanbul'),
  learning: [{ language: 'de', level: 'A2', goals: 'Prepare for a trip next summer' }],
  credits: 100,
});

await mutate('seed:upsertStudent', {
  ...common(ids.admin, ACCOUNTS.admin, 'en', 'Europe/Istanbul'),
  learning: [],
  credits: 0,
});
await mutate('devTools:setRoles', { clerkId: ids.admin, roles: ['student', 'admin'] });

const weekdays = [1, 2, 3, 4, 5, 6, 0];
await mutate('seed:upsertTeacher', {
  ...common(ids.teacher, ACCOUNTS.teacher, 'en', 'Europe/Istanbul'),
  type: 'community',
  teachingLanguages: [
    { code: 'en', level: 'native' },
    { code: 'tr', level: 'C2' },
  ],
  spokenLanguages: [{ code: 'de', level: 'B2' }],
  headline: 'Relaxed English conversation practice with Teo',
  about:
    'Everyday conversation is my focus: we talk about your life, your work and your plans. ' +
    'Lessons are relaxed, structured and adapted to your goals. After each lesson you get a short ' +
    'list of words and corrections to review. I like to mix real articles, short videos and role ' +
    'plays instead of boring drills. Mistakes are welcome here: we fix them together without ' +
    'stress. Book a trial lesson and let us find the right plan for you.',
  specialties: ['conversation', 'beginners'],
  photoKey: PHOTO_KEY,
  introVideoKey: VIDEO_KEY,
  minNoticeMinutes: 60,
  bufferMinutes: 5,
  instantBooking: false,
  prices: { lesson25: 800, lesson50: 1500, trial25: 500 },
  packageDiscounts: { pack5: 5, pack10: 10 },
  offersTrial: true,
  stats: {
    lessonsTaught: 0,
    students: 0,
    ratingAvg: 0,
    ratingCount: 0,
    attendanceRate: 0,
    cancellationRate: 0,
    onTimeUploadRate: 0,
    responseMinutesMedian: 0,
  },
  // Open 08:00 to 22:00 (Istanbul time) every day, so a lesson can be booked at any hour you test.
  rules: weekdays.map((weekday) => ({ weekday, startMinute: 8 * 60, endMinute: 22 * 60 })),
});

console.log('Demo accounts (sign in on /sign-in with the e-mail and the password):');
for (const [role, { email }] of Object.entries(ACCOUNTS))
  console.log(`  ${role.padEnd(8)} ${email}`);
console.log(`  password ${PASSWORD}`);
console.log('The student has 100 credits and the teacher is listed and open every day.');
console.log('Run `pnpm seed:accounts:clear` to remove them.');
