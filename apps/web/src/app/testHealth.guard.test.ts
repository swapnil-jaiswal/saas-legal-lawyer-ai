// The slow and one-off failing tests were repaired at their cause: no fixed timer waits, no raised limits, and no
// dynamic import standing in for a wait on a lazy panel. These guards read the test files as written so the fault
// cannot come back without a failing test that names it.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = (name: string): string => readFileSync(new URL(name, import.meta.url), 'utf8');

describe('repaired test files keep their cause fixed', () => {
  it('the draft tools test waits on the panel, not on the module import', () => {
    const src = source('./MatterWorkspace.draftTools.test.tsx');
    expect(src).not.toMatch(/await import\(/);
  });

  it('the draft tools test has no fixed timer waits', () => {
    const src = source('./MatterWorkspace.draftTools.test.tsx');
    expect(src).not.toMatch(/setTimeout\s*\(/);
  });

  it('the draft tools test keeps the default time limits', () => {
    const src = source('./MatterWorkspace.draftTools.test.tsx');
    expect(src).not.toMatch(/vi\.setConfig\(\{\s*testTimeout/);
    expect(src).not.toMatch(/\{\s*timeout:\s*\d+/);
  });

  it('the admin page test waits on the answer, not on a zero timer', () => {
    const src = source('../admin/main.test.tsx');
    expect(src).not.toMatch(/setTimeout\s*\(/);
  });

  it('the final Word panel test waits on the read, not on a zero timer', () => {
    const src = source('../features/finalWord/FinalWordPanel.test.tsx');
    expect(src).not.toMatch(/setTimeout\s*\(/);
  });
});
