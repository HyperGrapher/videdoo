import { describe, expect, it } from 'vitest';
import { avatarTint, avatarTints, initials } from './avatar';

describe('avatar helpers', () => {
  it('takes the first and last initials', () => {
    expect(initials('Anna Maria Schmidt')).toBe('AS');
    expect(initials('elif')).toBe('E');
    expect(initials('  ')).toBe('');
    expect(initials(undefined)).toBe('');
    expect(initials('İsmail özdemir')).toBe('İÖ');
  });

  it('gives the same id the same tint, from the token list', () => {
    expect(avatarTint('user_1')).toBe(avatarTint('user_1'));
    expect(avatarTints).toContain(avatarTint('abc'));
    const used = new Set(Array.from({ length: 64 }, (_, i) => avatarTint(`id${i}`)));
    expect(used.size).toBeGreaterThan(4);
  });
});
