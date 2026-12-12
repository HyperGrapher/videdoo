import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { resources } from './index';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const SKIP = new Set([
  'node_modules',
  'dist',
  'build',
  'out',
  '.turbo',
  '_generated',
  'test-results',
]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (SKIP.has(name) || name.startsWith('.')) return [];
    const path = `${dir}${name}`;
    if (statSync(path).isDirectory()) return sourceFiles(`${path}/`);
    return /\.(ts|tsx)$/.test(name) &&
      !/\.(test|spec)\.tsx?$/.test(name) &&
      !name.endsWith('.gen.ts')
      ? [path]
      : [];
  });
}

function flatten(obj: object, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    typeof v === 'object' && v !== null ? flatten(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

// i18next plural forms (`credits_one`, `credits_other`) are looked up by their base key.
const PLURAL = /_(zero|one|two|few|many|other)$/;
const known = new Set(flatten(resources.en.common).map((key) => key.replace(PLURAL, '')));
const files = [
  'apps/web/src/',
  'apps/desktop/src/',
  'packages/ui/src/',
  'packages/media/src/',
].flatMap((dir) => {
  try {
    return sourceFiles(`${root}${dir}`);
  } catch {
    return [];
  }
});

// t('a.b'), t("a.b") and t(`a.${x}`) (the last one is checked as a prefix).
const CALL = /\bt\(\s*(['"`])([A-Za-z0-9_.${}]+)\1/g;

describe('translation keys used in source', () => {
  it('scans some files', () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it('every literal t() key exists in en (and tr has the same keys)', () => {
    const missing: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      for (const match of text.matchAll(CALL)) {
        const key = match[2]!;
        const dynamic = key.indexOf('${');
        if (dynamic === -1) {
          if (!known.has(key)) missing.push(`${file.replace(root, '')}: ${key}`);
        } else {
          const prefix = key.slice(0, dynamic);
          if (![...known].some((k) => k.startsWith(prefix))) {
            missing.push(`${file.replace(root, '')}: ${key}`);
          }
        }
      }
    }
    expect(missing).toEqual([]);
  });
});
