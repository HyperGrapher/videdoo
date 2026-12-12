import { cronJobs } from 'convex/server';
import { internal } from './_generated/api';

const crons = cronJobs();

// The scheduled job on each request is the main path; this sweep catches any that did not run.
crons.interval('expire lesson requests', { minutes: 5 }, internal.lessons.expireDueRequests);
crons.interval('sweep packages', { hours: 1 }, internal.packages.sweep);
crons.interval('delete unattached uploads', { hours: 24 }, internal.uploads.cleanupOrphans);

export default crons;
