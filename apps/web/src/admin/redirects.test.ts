import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (path: string): string => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

describe('public/_redirects', () => {
  it('sends /Admin and /ADMIN to /admin with a temporary redirect', () => {
    const lines = read('../../public/_redirects').split(/\r?\n/).map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('#'));
    expect(lines).toContain('/Admin /admin 302');
    expect(lines).toContain('/ADMIN /admin 302');
    expect(lines).toContain('/Admin/ /admin 302');
    // The rules match capitals exactly (checked with the Pages emulator): a rule from /admin itself would be a loop.
    expect(lines.some((line) => line.startsWith('/admin'))).toBe(false);
  });
});
