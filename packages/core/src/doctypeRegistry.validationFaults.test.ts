import { describe, expect, it } from 'vitest';
import { buildRegistry, validateDefinition } from './doctypeRegistry';

const base = {
  kind: 'arzi-doctype', version: 1, id: 'sample_application', title: 'Sample application', family: 'application',
  forum: 'high_court', confirmed: false, parent: null,
  parties: [{ role: 'petitioner', label: 'Applicant' }],
  sections: [{ key: 'application', title: 'Application', source: 'model', sworn: false, required: true, requiresFacts: true, contextFrom: [] }],
  layout: [{ kind: 'model', section: 'application' }],
  questions: [], dateFields: [], limitationCheck: true, numbering: {},
};

describe('a definition whose data cannot be read cleanly', () => {
  it('reports faults for an extra non-cloneable field instead of throwing', () => {
    let result: ReturnType<typeof validateDefinition> | undefined;
    expect(() => { result = validateDefinition({ ...base, extra: () => 'not cloneable' } as unknown); }).not.toThrow();
    expect(result?.ok).toBe(false);
    expect(result?.ok === false ? result.errors.length : 0).toBeGreaterThan(0);
  });

  it('reports faults for a throwing getter instead of throwing', () => {
    const raw = { ...base, get title(): string { throw new Error('boom'); } };
    let result: ReturnType<typeof validateDefinition> | undefined;
    expect(() => { result = validateDefinition(raw); }).not.toThrow();
    expect(result?.ok).toBe(false);
    expect(result?.ok === false ? result.errors.length : 0).toBeGreaterThan(0);
  });

  it('buildRegistry rejects an unreadable definition and keeps building', () => {
    const raw = { ...base, get title(): string { throw new Error('boom'); } };
    let registry: ReturnType<typeof buildRegistry> | undefined;
    expect(() => { registry = buildRegistry([raw]); }).not.toThrow();
    expect(registry?.rejected.length).toBe(1);
    expect(registry?.definitions.length).toBe(0);
  });

  it('still accepts a valid definition', () => {
    const result = validateDefinition(base);
    expect(result.ok).toBe(true);
  });
});
