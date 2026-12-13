/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as admin from "../admin.js";
import type * as adminApplications from "../adminApplications.js";
import type * as adminCampaigns from "../adminCampaigns.js";
import type * as adminLedger from "../adminLedger.js";
import type * as adminLessons from "../adminLessons.js";
import type * as adminUsers from "../adminUsers.js";
import type * as attendance from "../attendance.js";
import type * as availability from "../availability.js";
import type * as calendar from "../calendar.js";
import type * as calls from "../calls.js";
import type * as crons from "../crons.js";
import type * as desktopAuth from "../desktopAuth.js";
import type * as devTools from "../devTools.js";
import type * as emails from "../emails.js";
import type * as health from "../health.js";
import type * as http from "../http.js";
import type * as issues from "../issues.js";
import type * as ledger from "../ledger.js";
import type * as lessonChat from "../lessonChat.js";
import type * as lessons from "../lessons.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_calendar from "../lib/calendar.js";
import type * as lib_callOps from "../lib/callOps.js";
import type * as lib_completion from "../lib/completion.js";
import type * as lib_crypto from "../lib/crypto.js";
import type * as lib_email from "../lib/email.js";
import type * as lib_holdback from "../lib/holdback.js";
import type * as lib_issueOps from "../lib/issueOps.js";
import type * as lib_ledger from "../lib/ledger.js";
import type * as lib_lessonOps from "../lib/lessonOps.js";
import type * as lib_notify from "../lib/notify.js";
import type * as lib_policy from "../lib/policy.js";
import type * as lib_r2 from "../lib/r2.js";
import type * as lib_r2Multipart from "../lib/r2Multipart.js";
import type * as lib_ratings from "../lib/ratings.js";
import type * as lib_recordingOps from "../lib/recordingOps.js";
import type * as lib_schedule from "../lib/schedule.js";
import type * as lib_teacherStats from "../lib/teacherStats.js";
import type * as lib_teachers from "../lib/teachers.js";
import type * as lib_validators from "../lib/validators.js";
import type * as messages from "../messages.js";
import type * as notes from "../notes.js";
import type * as notifications from "../notifications.js";
import type * as packages from "../packages.js";
import type * as payouts from "../payouts.js";
import type * as recordings from "../recordings.js";
import type * as reviews from "../reviews.js";
import type * as seed from "../seed.js";
import type * as settings from "../settings.js";
import type * as signals from "../signals.js";
import type * as slides from "../slides.js";
import type * as teacher from "../teacher.js";
import type * as teacherApplications from "../teacherApplications.js";
import type * as teacherStats from "../teacherStats.js";
import type * as teachers from "../teachers.js";
import type * as techCheck from "../techCheck.js";
import type * as turn from "../turn.js";
import type * as uploads from "../uploads.js";
import type * as users from "../users.js";
import type * as wallet from "../wallet.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  admin: typeof admin;
  adminApplications: typeof adminApplications;
  adminCampaigns: typeof adminCampaigns;
  adminLedger: typeof adminLedger;
  adminLessons: typeof adminLessons;
  adminUsers: typeof adminUsers;
  attendance: typeof attendance;
  availability: typeof availability;
  calendar: typeof calendar;
  calls: typeof calls;
  crons: typeof crons;
  desktopAuth: typeof desktopAuth;
  devTools: typeof devTools;
  emails: typeof emails;
  health: typeof health;
  http: typeof http;
  issues: typeof issues;
  ledger: typeof ledger;
  lessonChat: typeof lessonChat;
  lessons: typeof lessons;
  "lib/auth": typeof lib_auth;
  "lib/calendar": typeof lib_calendar;
  "lib/callOps": typeof lib_callOps;
  "lib/completion": typeof lib_completion;
  "lib/crypto": typeof lib_crypto;
  "lib/email": typeof lib_email;
  "lib/holdback": typeof lib_holdback;
  "lib/issueOps": typeof lib_issueOps;
  "lib/ledger": typeof lib_ledger;
  "lib/lessonOps": typeof lib_lessonOps;
  "lib/notify": typeof lib_notify;
  "lib/policy": typeof lib_policy;
  "lib/r2": typeof lib_r2;
  "lib/r2Multipart": typeof lib_r2Multipart;
  "lib/ratings": typeof lib_ratings;
  "lib/recordingOps": typeof lib_recordingOps;
  "lib/schedule": typeof lib_schedule;
  "lib/teacherStats": typeof lib_teacherStats;
  "lib/teachers": typeof lib_teachers;
  "lib/validators": typeof lib_validators;
  messages: typeof messages;
  notes: typeof notes;
  notifications: typeof notifications;
  packages: typeof packages;
  payouts: typeof payouts;
  recordings: typeof recordings;
  reviews: typeof reviews;
  seed: typeof seed;
  settings: typeof settings;
  signals: typeof signals;
  slides: typeof slides;
  teacher: typeof teacher;
  teacherApplications: typeof teacherApplications;
  teacherStats: typeof teacherStats;
  teachers: typeof teachers;
  techCheck: typeof techCheck;
  turn: typeof turn;
  uploads: typeof uploads;
  users: typeof users;
  wallet: typeof wallet;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  prosemirrorSync: import("@convex-dev/prosemirror-sync/_generated/component.js").ComponentApi<"prosemirrorSync">;
};
