import { cronJobs } from 'convex/server';
import { internal } from './_generated/api';

const crons = cronJobs();

// The scheduled job on each request is the main path; this sweep catches any that did not run.
crons.interval('expire lesson requests', { minutes: 5 }, internal.lessons.expireDueRequests);
crons.interval('sweep packages', { hours: 1 }, internal.packages.sweep, {});
crons.interval('delete unattached uploads', { hours: 24 }, internal.uploads.cleanupOrphans);

crons.interval('auto-confirm lessons', { minutes: 10 }, internal.lessons.autoConfirmDue);
crons.interval('escalate unanswered issues', { hours: 1 }, internal.issues.escalateDue);
crons.interval('close finished rooms', { minutes: 5 }, internal.lessons.closeDueRooms);
// Recordings past their deadline become missed; teachers get the 12 h and 2 h reminders.
crons.interval('recording deadlines', { minutes: 10 }, internal.recordings.processDeadlines);
// Recordings are deleted 7 days after upload, and a student's delete once the issue window is over.
crons.interval('delete expired recordings', { hours: 1 }, internal.recordings.sweepRecordings);
// Stats and the reliability check (hide or list again) once a day.
crons.interval('teacher stats and reliability', { hours: 24 }, internal.teacherStats.refreshAll);
crons.interval('clean call signals', { minutes: 10 }, internal.signals.cleanup);

export default crons;
