/**
 * Avatar helpers (spec §3.4): initials and a tint picked from the person's id, so the same person
 * always gets the same colour. The tints are token pairs from globals.css, never random colours.
 */
export const avatarTints = [
  'bg-brand-soft text-brand-soft-foreground',
  'bg-success-soft text-success-soft-foreground',
  'bg-warning-soft text-warning-soft-foreground',
  'bg-info-soft text-info-soft-foreground',
  'bg-destructive-soft text-destructive-soft-foreground',
  'bg-muted text-foreground',
  'bg-[color-mix(in_oklch,var(--brand-soft),var(--info-soft))] text-info-soft-foreground',
  'bg-[color-mix(in_oklch,var(--warning-soft),var(--destructive-soft))] text-destructive-soft-foreground',
] as const;

/** A stable tint for an id (FNV-1a hash). */
export function avatarTint(id: string): (typeof avatarTints)[number] {
  let hash = 0x811c9dc5;
  for (let index = 0; index < id.length; index += 1) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return avatarTints[(hash >>> 0) % avatarTints.length]!;
}

/** Up to two initials: first and last word ("Anna Maria Schmidt" → "AS"). */
export function initials(name: string | undefined): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const first = Array.from(words[0]!)[0] ?? '';
  const last = words.length > 1 ? (Array.from(words[words.length - 1]!)[0] ?? '') : '';
  return (first + last).toLocaleUpperCase();
}
