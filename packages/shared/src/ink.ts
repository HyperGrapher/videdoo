/** Ink for annotation (plan/05). Colors are data sent with each stroke, not theme tokens. */
import type { StrokeAuthor, StrokeTool } from './strokes';

/** The student has one fixed colour; the teacher's palette never offers it, so the two differ. */
export const STUDENT_INK_COLOR = '#2563eb';
export const TEACHER_INK_COLORS = ['#dc2626', '#16a34a', '#111827', '#ea580c', '#9333ea'] as const;

/** Widths are fractions of the slide width. */
export const INK_WIDTHS: Record<StrokeTool, { thin: number; thick: number }> = {
  pen: { thin: 0.003, thick: 0.007 },
  highlighter: { thin: 0.016, thick: 0.03 },
  eraser: { thin: 0.02, thick: 0.045 },
};

export const HIGHLIGHTER_ALPHA = 0.35;

export function isAllowedColor(author: StrokeAuthor, color: string): boolean {
  return author === 'student'
    ? color === STUDENT_INK_COLOR
    : (TEACHER_INK_COLORS as readonly string[]).includes(color);
}
