import type { LessonPrices } from '@videdoo/shared';
import type { Doc } from '../_generated/dataModel';
import { publicReadUrl, type R2Config } from './r2';

/** R2 keys of an applicant's files all start with this, so a key can be tied to its owner. */
export function applicationKeyPrefix(userId: string, purpose?: string): string {
  return `teacher-applications/${userId}/${purpose ? `${purpose}/` : ''}`;
}

/** The whole key `createUploadUrl` makes: nothing else is accepted, so no `..` or other tricks. */
const APPLICATION_KEY =
  /^teacher-applications\/([a-z0-9]+)\/(photo|introVideo|credential)\/[0-9a-f-]{36}-[a-z0-9-]{1,40}\.(jpg|png|webp|mp4|webm|mov|pdf|bin)$/;

/** True only for a key this server issued for this user and this purpose. */
export function isOwnApplicationKey(key: string, userId: string, purpose: string): boolean {
  const match = APPLICATION_KEY.exec(key);
  return match !== null && match[1] === userId && match[2] === purpose;
}

/** The cheapest regular lesson price of a teacher, in credit cents (what search shows as "from"). */
export function fromPriceCents(prices: LessonPrices): number | undefined {
  const regular = [prices.lesson25, prices.lesson50].filter((p): p is number => p !== undefined);
  return regular.length === 0 ? undefined : Math.min(...regular);
}

/**
 * A teacher appears in search when visible, not hidden by the reliability check and at least one
 * regular lesson price is set.
 */
export function isListed(
  profile: Pick<Doc<'teacherProfiles'>, 'visible' | 'prices'> & {
    hiddenByReliability?: boolean;
  },
): boolean {
  return (
    profile.visible &&
    profile.hiddenByReliability !== true &&
    fromPriceCents(profile.prices) !== undefined
  );
}

/** What anyone may see of a teacher: no e-mail, no files other than the photo. */
export async function toPublicCard(
  profile: Doc<'teacherProfiles'>,
  user: Doc<'users'> | null,
  config: R2Config | null,
) {
  return {
    _id: profile._id,
    /** The teacher's account, which bookings and availability refer to. */
    userId: profile.userId,
    displayName: user?.displayName ?? '',
    photoUrl: await publicReadUrl(config, profile.photoKey),
    /** For the hover preview on search cards and the player on the profile. */
    introVideoUrl: await publicReadUrl(config, profile.introVideoKey),
    headline: profile.headline,
    type: profile.type,
    teachingLanguages: profile.teachingLanguages,
    spokenLanguages: profile.spokenLanguages,
    specialties: profile.specialties,
    /** The teacher's zone, public already through `availability.freeSlots`. */
    timeZone: profile.timeZone,
    prices: profile.prices,
    offersTrial: profile.offersTrial,
    instantBooking: profile.instantBooking,
    fromPriceCents: fromPriceCents(profile.prices),
    stats: profile.stats,
    registeredAt: profile.registeredAt,
  };
}

/** Last part of an R2 key without the random prefix: the file name the teacher uploaded. */
export function fileLabel(key: string): string {
  const last = key.split('/').pop() ?? key;
  return last.replace(/^[0-9a-f-]{36}-/, '');
}
