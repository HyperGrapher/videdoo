// Demo data for a development Convex deployment: teachers with profiles, prices and weekly hours,
// students with learning profiles and credits, and one commission campaign.
//
//   pnpm seed          creates or updates the demo data (safe to run again)
//   pnpm seed:clear    removes it
//
// It talks to the deployment in the monorepo-root .env.local (VITE_CONVEX_URL + CONVEX_DEPLOY_KEY)
// and only works where DEV_TOOLS=on is set on that deployment. Demo accounts have a clerkId that
// starts with `seed_`; nobody can sign in as them. Faker is used here, not in the Convex bundle.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Faker, de, en, base, es, fr, it, nl, pl, pt_PT, sv, tr } from '@faker-js/faker';
import { ConvexHttpClient } from 'convex/browser';

const rootEnv = fileURLToPath(new URL('../../../.env.local', import.meta.url));
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const mode = process.argv[2] ?? 'seed';
const url = process.env.VITE_CONVEX_URL;
const key = process.env.CONVEX_DEPLOY_KEY;
if (!url || !key) {
  console.error('Set VITE_CONVEX_URL and CONVEX_DEPLOY_KEY (root .env.local).');
  process.exit(1);
}
const client = new ConvexHttpClient(url, { logger: false });
// Not in the public types, but how `convex run` itself calls internal functions.
client.setAdminAuth(key);
const mutate = (name, args = {}) => client.mutation(name, args);

console.log(`Deployment: ${new URL(url).hostname}`);

if (mode === 'clear') {
  const accounts = await mutate('seed:demoAccounts');
  for (const clerkId of accounts) await mutate('devTools:deleteUser', { clerkId });
  const campaigns = await mutate('seed:removeCampaign');
  console.log(`Removed ${accounts.length} demo accounts and ${campaigns} campaign(s).`);
  console.log(
    'Files under seed/ in R2 are tiny and are left in place (the next seed reuses them).',
  );
  process.exit(0);
}
if (mode !== 'seed') {
  console.error('Usage: seed.mjs [seed|clear]');
  process.exit(1);
}

// --- Data ---------------------------------------------------------------------------------

const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();
const LANGUAGES = ['de', 'en', 'es', 'fr', 'it', 'nl', 'pl', 'pt', 'sv', 'tr'];
const LANGUAGE_NAMES = {
  de: 'German',
  en: 'English',
  es: 'Spanish',
  fr: 'French',
  it: 'Italian',
  nl: 'Dutch',
  pl: 'Polish',
  pt: 'Portuguese',
  sv: 'Swedish',
  tr: 'Turkish',
};
const zones = {
  de: ['Europe/Berlin'],
  en: ['Europe/London', 'America/New_York'],
  es: ['Europe/Madrid'],
  fr: ['Europe/Paris'],
  it: ['Europe/Rome'],
  nl: ['Europe/Amsterdam'],
  pl: ['Europe/Warsaw'],
  pt: ['Europe/Lisbon'],
  sv: ['Europe/Stockholm'],
  tr: ['Europe/Istanbul'],
};
const locales = { de, en, es, fr, it, nl, pl, pt: pt_PT, sv, tr };
// One generator per teacher language (names that fit), all seeded so a re-run gives the same people.
const fakers = Object.fromEntries(
  Object.entries(locales).map(([code, locale], index) => {
    const f = new Faker({ locale: [locale, en, base] });
    f.seed(2026 + index);
    return [code, f];
  }),
);
const f = new Faker({ locale: [en, base] });
f.seed(2026);

const SPECIALTIES = ['conversation', 'business', 'exam', 'grammar', 'beginners'];
const OPENING = {
  conversation:
    'Everyday conversation is my focus: we talk about your life, your work and your plans.',
  business: 'I help professionals with meetings, presentations, e-mails and negotiations.',
  exam: 'I prepare students for official exams with real practice tasks and clear feedback.',
  grammar: 'Grammar finally makes sense when it is explained with examples you can use today.',
  beginners:
    'Starting from zero is my favourite: you will speak your first sentences in lesson one.',
};
const MIDDLE = [
  'Lessons are relaxed, structured and adapted to your goals.',
  'After each lesson you get a short list of words and corrections to review.',
  'I like to mix real articles, short videos and role plays instead of boring drills.',
  'We start with a quick chat to see your level and what you want to reach.',
  'Mistakes are welcome here: we fix them together without stress.',
  'I have taught students of every age, from curious teenagers to retired travellers.',
  'You decide the pace, and I make sure every minute of the lesson is useful.',
  'Expect plenty of speaking time and just enough theory to keep you moving.',
];
const CLOSING = [
  'Book a trial lesson and let us find the right plan for you.',
  'Send me a message with your goals and we will plan the first lessons together.',
  'I look forward to meeting you in the lesson room.',
];
const HEADLINES = {
  conversation: (l, n) => `Relaxed ${l} conversation practice with ${n}`,
  business: (l, n) => `${l} for work and meetings with ${n}`,
  exam: (l, n) => `Pass your ${l} exam with ${n}`,
  grammar: (l, n) => `Clear ${l} grammar and confident speaking with ${n}`,
  beginners: (l, n) => `${l} from zero, step by step, with ${n}`,
};
const GOALS = [
  'Speak with colleagues on the job',
  'Prepare for a trip next summer',
  'Pass an exam in a few months',
  'Move abroad and feel at home',
  'Chat with family and friends',
  'Read books in the original language',
];

const wordCount = (text) => text.trim().split(/\s+/).length;
function makeAbout(specialties) {
  for (;;) {
    const parts = [
      OPENING[specialties[0]],
      ...f.helpers.arrayElements(MIDDLE, f.number.int({ min: 4, max: 6 })),
      f.helpers.arrayElement(CLOSING),
    ];
    const text = parts.join(' ');
    if (wordCount(text) >= 62 && wordCount(text) <= 190) return text;
  }
}

function avatarSvg(name, hue) {
  const initials = name
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256" role="img" aria-label="${name}"><rect width="256" height="256" fill="hsl(${hue} 45% 38%)"/><text x="50%" y="54%" font-family="Arial, sans-serif" font-size="104" font-weight="700" fill="white" text-anchor="middle" dominant-baseline="middle">${initials}</text></svg>`;
}

function weeklyRules() {
  const days = f.helpers.arrayElements([1, 2, 3, 4, 5, 6, 0], f.number.int({ min: 3, max: 6 }));
  const patterns = [
    [[9 * 60, 13 * 60]],
    [[17 * 60, 21 * 60]],
    [
      [9 * 60, 12 * 60],
      [14 * 60, 18 * 60],
    ],
    [[10 * 60, 16 * 60]],
    [
      [8 * 60, 11 * 60],
      [18 * 60, 21 * 60],
    ],
  ];
  return days.flatMap((weekday) =>
    f.helpers
      .arrayElement(patterns)
      .map(([startMinute, endMinute]) => ({ weekday, startMinute, endMinute })),
  );
}

// --- R2 files -----------------------------------------------------------------------------

async function upload(key, contentType, body) {
  const target = await mutate('seed:signedPut', { key, contentType, size: body.length });
  if (!target) return false;
  const response = await fetch(target.url, { method: 'PUT', headers: target.headers, body });
  if (!response.ok) throw new Error(`Upload of ${key} failed: ${response.status}`);
  return true;
}

const videoPath = fileURLToPath(new URL('./seed-assets/intro-placeholder.mp4', import.meta.url));
const VIDEO_KEY = 'seed/intro-placeholder.mp4';
const filesOk = await upload(VIDEO_KEY, 'video/mp4', readFileSync(videoPath));
if (!filesOk) console.warn('R2 is not configured here: demo photos and videos will not load.');

// --- Teachers -----------------------------------------------------------------------------

const TEACHERS = 24;
let teachersDone = 0;
for (let i = 0; i < TEACHERS; i++) {
  const language = LANGUAGES[i % LANGUAGES.length];
  const person = fakers[language];
  const first = person.person.firstName();
  const last = person.person.lastName();
  const displayName = `${first} ${last}`;
  const clerkId = `seed_teacher_${String(i + 1).padStart(2, '0')}`;
  const type = f.helpers.weightedArrayElement([
    { value: 'community', weight: 7 },
    { value: 'professional', weight: 3 },
  ]);
  const specialties = f.helpers.arrayElements(SPECIALTIES, f.number.int({ min: 1, max: 3 }));
  const teachingLanguages = [{ code: language, level: 'native' }];
  if (f.number.int({ min: 1, max: 100 }) <= 30) {
    teachingLanguages.push({
      code: f.helpers.arrayElement(LANGUAGES.filter((code) => code !== language)),
      level: 'C2',
    });
  }
  const spoken = f.helpers
    .arrayElements(
      ['en', 'de', 'es', 'fr', 'tr', 'it'].filter((code) => code !== language),
      f.number.int({ min: 1, max: 3 }),
    )
    .map((code) => ({ code, level: f.helpers.arrayElement(['B2', 'C1', 'C2']) }));

  const price25 =
    (type === 'professional'
      ? f.number.int({ min: 10, max: 28 })
      : f.number.int({ min: 5, max: 12 })) * 100;
  const price50 = Math.round((price25 * f.number.float({ min: 1.7, max: 1.95 })) / 50) * 50;
  const offersTrial = f.number.int({ min: 1, max: 100 }) <= 65;
  const minPrice = type === 'professional' ? 1000 : 500;
  const prices = {
    lesson25: price25,
    lesson50: price50,
    ...(offersTrial ? { trial25: Math.max(minPrice, Math.round(price25 / 2 / 100) * 100) } : {}),
  };
  const packageDiscounts = {
    pack5: 5,
    pack10: 10,
    ...(f.number.int({ min: 0, max: 1 }) ? { pack20: 15 } : {}),
  };

  const isNew = i % 6 === 5; // a few brand-new teachers (new-teacher campaign, no lessons yet)
  const lessonsTaught = isNew ? 0 : f.number.int({ min: 12, max: 420 });
  const ratingCount = Math.round(lessonsTaught * f.number.float({ min: 0.15, max: 0.4 }));
  const stats = {
    lessonsTaught,
    students: Math.max(isNew ? 0 : 3, Math.round(lessonsTaught / f.number.int({ min: 3, max: 9 }))),
    ratingAvg: ratingCount > 0 ? Math.round(f.number.float({ min: 4.3, max: 5 }) * 10) / 10 : 0,
    ratingCount,
    attendanceRate: isNew ? 0 : Math.round(f.number.float({ min: 0.93, max: 1 }) * 100) / 100,
    cancellationRate: isNew ? 0 : Math.round(f.number.float({ min: 0, max: 0.08 }) * 100) / 100,
    onTimeUploadRate: isNew ? 0 : Math.round(f.number.float({ min: 0.85, max: 1 }) * 100) / 100,
    responseMinutesMedian: isNew ? 0 : f.number.int({ min: 5, max: 180 }),
  };

  const photoKey = `seed/avatars/${clerkId}.svg`;
  if (filesOk) {
    await upload(
      photoKey,
      'image/svg+xml',
      Buffer.from(avatarSvg(displayName, f.number.int({ min: 0, max: 359 }))),
    );
  }

  await mutate('seed:upsertTeacher', {
    clerkId,
    email: `delivered+${clerkId.replace(/_/g, '-')}@resend.dev`,
    displayName,
    timeZone: f.helpers.arrayElement(zones[language]),
    uiLanguage: language === 'tr' ? 'tr' : 'en',
    createdAt:
      now - (isNew ? f.number.int({ min: 3, max: 25 }) : f.number.int({ min: 40, max: 420 })) * DAY,
    type,
    teachingLanguages,
    spokenLanguages: spoken,
    headline: HEADLINES[specialties[0]](LANGUAGE_NAMES[language], first),
    about: makeAbout(specialties),
    specialties,
    photoKey,
    introVideoKey: VIDEO_KEY,
    minNoticeMinutes: f.helpers.arrayElement([60, 120, 240, 720]),
    bufferMinutes: f.helpers.arrayElement([0, 5, 10, 15]),
    instantBooking: f.number.int({ min: 1, max: 100 }) <= 30,
    prices,
    packageDiscounts,
    offersTrial,
    stats,
    rules: weeklyRules(),
  });
  teachersDone++;
}

// --- Students and the campaign ------------------------------------------------------------

const STUDENTS = 8;
const studentIds = [];
for (let i = 0; i < STUDENTS; i++) {
  const language = f.helpers.arrayElement(['tr', 'en']);
  const name = `${fakers.en.person.firstName()} ${fakers.en.person.lastName()}`;
  const clerkId = `seed_student_${String(i + 1).padStart(2, '0')}`;
  studentIds.push(clerkId);
  const learning = f.helpers
    .arrayElements(LANGUAGES, f.number.int({ min: 1, max: 2 }))
    .map((code) => ({
      language: code,
      level: f.helpers.arrayElement(['A1', 'A2', 'B1', 'B2', 'unsure']),
      goals: f.helpers.arrayElement(GOALS),
    }));
  await mutate('seed:upsertStudent', {
    clerkId,
    email: `delivered+${clerkId.replace(/_/g, '-')}@resend.dev`,
    displayName: name,
    timeZone: f.helpers.arrayElement(['Europe/Istanbul', 'Europe/Berlin', 'Europe/London']),
    uiLanguage: language,
    createdAt: now - f.number.int({ min: 2, max: 200 }) * DAY,
    learning,
    credits: f.helpers.arrayElement([10, 25, 50, 100]),
  });
}

// --- Lesson, money and review history -----------------------------------------------------
// Only some teachers get history (every other established one); the rest, and every "new"
// teacher, stay like freshly registered accounts. Students 7 and 8 stay history-free too.

const REVIEWS = [
  'Patient and well prepared. Every lesson felt useful and I could feel myself improving.',
  'Lovely lessons. Clear corrections and a short word list after each one.',
  'Great energy, lots of speaking time. I finally dare to talk to colleagues.',
  'Friendly and organised. We stuck to my goals and I passed my test.',
  'Very good at explaining grammar without making it boring.',
  'Relaxed, on time, and always had a plan. Recommended.',
];
let historyLessons = 0;
let historyReviews = 0;
for (let i = 0; i < TEACHERS; i++) {
  if (i % 6 === 5 || i % 2 === 1) continue; // new teachers and every other one stay empty
  const teacherId = `seed_teacher_${String(i + 1).padStart(2, '0')}`;
  const students = f.helpers.arrayElements(
    studentIds.slice(0, 6),
    f.number.int({ min: 1, max: 3 }),
  );
  for (const studentId of students) {
    const past = f.number.int({ min: 2, max: 6 });
    const lessons = Array.from({ length: past }, (_, n) => ({
      outcome: 'completed',
      startsAt:
        Math.round((now - (past - n) * f.number.int({ min: 4, max: 9 }) * DAY) / 3.6e6) * 3.6e6,
      durationMin: f.helpers.arrayElement([25, 50, 50]),
      // Some lessons are never rated.
      ...(f.number.int({ min: 1, max: 100 }) <= 75
        ? {
            stars: f.helpers.weightedArrayElement([
              { value: 5, weight: 6 },
              { value: 4, weight: 3 },
              { value: 3, weight: 1 },
            ]),
          }
        : {}),
    }));
    if (f.number.int({ min: 1, max: 100 }) <= 30) {
      lessons.push({
        outcome: 'cancelled',
        startsAt: Math.round((now - 2 * DAY) / 3.6e6) * 3.6e6,
        durationMin: 25,
      });
    }
    if (f.number.int({ min: 1, max: 100 }) <= 60) {
      lessons.push({
        outcome: 'upcoming',
        startsAt: Math.round((now + f.number.int({ min: 2, max: 6 }) * DAY) / 3.6e6) * 3.6e6,
        durationMin: f.helpers.arrayElement([25, 50]),
      });
    }
    const wantsReview = past >= 3 && f.number.int({ min: 1, max: 100 }) <= 60;
    const created = await mutate('seed:upsertHistory', {
      teacherClerkId: teacherId,
      studentClerkId: studentId,
      lessons,
      ...(wantsReview
        ? {
            review: {
              stars: f.helpers.arrayElement([5, 5, 4]),
              body: f.helpers.arrayElement(REVIEWS),
            },
          }
        : {}),
    });
    historyLessons += created;
    if (created && wantsReview) historyReviews++;
  }
}

await mutate('seed:upsertCampaign', {
  rates: { trial: 0, single: 1500, pack5: 1400, pack10: 1300, pack15: 1200, pack20: 1200 },
});

console.log(`Seeded ${teachersDone} teachers, ${STUDENTS} students and 1 campaign.`);
console.log(
  `History: ${historyLessons} lessons (with their money movements) and ${historyReviews} reviews.`,
);
console.log('Run `pnpm seed:clear` to remove them. Demo accounts cannot sign in.');
