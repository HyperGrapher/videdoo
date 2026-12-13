import type { NotificationKind } from '@videdoo/shared';
import en from '@videdoo/i18n/locales/en/common.json';
import tr from '@videdoo/i18n/locales/tr/common.json';

type Messages = typeof en;
const MESSAGES: Record<'en' | 'tr', Messages> = { en, tr };

/** Kinds that send an e-mail (plan/08 "Notifications"). Reminders are filtered by slot, messages by digest. */
const EMAIL_KINDS = new Set<NotificationKind>([
  'lesson_requested',
  'lesson_booked',
  'lesson_accepted',
  'lesson_declined',
  'lesson_expired',
  'lesson_cancelled',
  'lesson_time_proposed',
  'lesson_rescheduled',
  'lesson_reminder',
  'package_expiring',
  'package_expired',
  'recording_due',
  'lesson_ended',
  'lesson_no_show',
  'issue_opened',
  'issue_updated',
  'issue_resolved',
  'payout_paid',
  'payout_rejected',
]);

export function kindSendsEmail(kind: NotificationKind): boolean {
  return EMAIL_KINDS.has(kind);
}

/** i18next-style `{{name}}` interpolation, enough for the shared message files. */
export function interpolate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => String(values[key] ?? ''));
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatWhen(ms: number, language: 'en' | 'tr', timeZone: string): string {
  try {
    return new Intl.DateTimeFormat(language === 'tr' ? 'tr-TR' : 'en-GB', {
      dateStyle: 'full',
      timeStyle: 'short',
      timeZone,
    }).format(ms);
  } catch {
    return new Date(ms).toISOString();
  }
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export interface EmailContent {
  language: 'en' | 'tr';
  recipientName: string;
  /** Subject, then body lines (already translated). */
  subject: string;
  lines: string[];
  buttonUrl: string;
  /** Where the e-mail settings are. */
  settingsUrl: string;
}

// E-mail clients ignore CSS variables, so the few colors here are literal values (the web theme
// tokens cannot be used); they match the light theme.
const STYLE = {
  body: 'font-family:Inter,Arial,sans-serif;font-size:16px;line-height:1.5;color:#1f2430',
  button:
    'display:inline-block;padding:10px 18px;border-radius:8px;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:600',
  footer: 'font-size:13px;color:#5b6270',
};

export function renderEmail(content: EmailContent): RenderedEmail {
  const m = MESSAGES[content.language].email;
  const greeting = interpolate(m.greeting, { name: content.recipientName });
  const paragraphs = content.lines
    .map((line) => `<p style="margin:0 0 12px">${escapeHtml(line)}</p>`)
    .join('');
  const html = `<!doctype html><html lang="${content.language}"><body style="${STYLE.body}">
<p style="margin:0 0 12px">${escapeHtml(greeting)}</p>
${paragraphs}
<p style="margin:16px 0"><a href="${escapeHtml(content.buttonUrl)}" style="${STYLE.button}">${escapeHtml(m.open)}</a></p>
<p style="${STYLE.footer}">${escapeHtml(m.footer)} <a href="${escapeHtml(content.settingsUrl)}">${escapeHtml(m.settings)}</a></p>
</body></html>`;
  const text = [
    greeting,
    '',
    ...content.lines,
    '',
    `${m.open}: ${content.buttonUrl}`,
    '',
    m.footer,
    `${m.settings}: ${content.settingsUrl}`,
  ].join('\n');
  return { subject: content.subject, html, text };
}

export function messagesFor(language: 'en' | 'tr') {
  return MESSAGES[language];
}

/** The text of a notification in a language: the same strings the bell shows. */
export function notificationText(
  language: 'en' | 'tr',
  kind: NotificationKind,
  values: { name: string; time: string; days: number; hours?: number },
): string {
  return interpolate(MESSAGES[language].notifications.kinds[kind], values);
}

export function subjectFor(
  language: 'en' | 'tr',
  kind: NotificationKind,
  values: { name: string },
): string {
  const subjects = MESSAGES[language].email.subjects as Record<string, string>;
  return interpolate(subjects[kind] ?? subjects.lesson_reminder!, values);
}

/**
 * Resend rejects mail to example domains with a 422. The test and seed accounts use Resend's own
 * `delivered+label@resend.dev` addresses, which it accepts and simulates; anything on a dummy
 * domain is skipped here rather than sent.
 */
export function canEmail(address: string): boolean {
  const domain = address.split('@')[1]?.toLowerCase();
  if (!domain || !address.includes('@')) return false;
  if (domain === 'example.com' || domain === 'example.org' || domain === 'example.net')
    return false;
  if (domain === 'test.com') return false;
  return !/\.(test|invalid|example|localhost)$/.test(domain);
}
