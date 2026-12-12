import { z } from 'zod';
import { MESSAGE_MAX_CHARS, REPORT_NOTE_MAX_CHARS } from '../messaging';

/** The composer in a conversation. */
export const messageFormSchema = z.object({
  body: z.string().trim().min(1).max(MESSAGE_MAX_CHARS),
});
export type MessageFormInput = z.infer<typeof messageFormSchema>;

/** The note on a report of a message. */
export const reportFormSchema = z.object({
  note: z.string().trim().max(REPORT_NOTE_MAX_CHARS),
});
export type ReportFormInput = z.infer<typeof reportFormSchema>;
