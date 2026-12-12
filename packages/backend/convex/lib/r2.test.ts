import { describe, expect, it } from 'vitest';
import { presign, type R2Config } from './r2';

const config: R2Config = { accountId: 'acct', accessKeyId: 'k', secretAccessKey: 's', bucket: 'b' };
const options = { method: 'GET', expiresSeconds: 60 } as const;

describe('presign', () => {
  it('signs a normal key', async () => {
    const url = await presign(config, 'teacher-applications/u1/photo/a.jpg', options);
    expect(url).toContain('/b/teacher-applications/u1/photo/a.jpg?');
  });

  it.each(['a/../b', 'a/./b', 'a//b', '/a', 'a/', '..', 'teacher-applications/me/photo/../../x/y'])(
    'refuses the key %s',
    async (key) => {
      await expect(presign(config, key, options)).rejects.toThrow('Invalid R2 key');
    },
  );
});
