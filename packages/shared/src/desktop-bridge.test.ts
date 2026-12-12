import { describe, expect, it } from 'vitest';
import { appVersionSchema } from './desktop-bridge';

describe('appVersionSchema', () => {
  it('requires a version and a platform', () => {
    expect(appVersionSchema.safeParse({ version: '0.0.0', platform: 'win32' }).success).toBe(true);
    expect(appVersionSchema.safeParse({ version: '', platform: 'win32' }).success).toBe(false);
    expect(appVersionSchema.safeParse({ version: '1' }).success).toBe(false);
  });
});
