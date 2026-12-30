import { describe, expect, it } from 'vitest';
import { buildRegistry, validateDefinition } from './doctypeRegistry';
import { definitionFor } from './buildDocument';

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

describe('a question that is shown on another question', () => {
  const withShowWhen = (showWhen: { question: string; answer: boolean }) => {
    const definition = JSON.parse(JSON.stringify(definitionFor('injunction_application'))) as {
      questions: { key: string; showWhen?: { question: string; answer: boolean } }[]
    };
    const reasons = definition.questions.find((question) => question.key === 'ex_parte_reasons')!;
    reasons.showWhen = showWhen;
    return definition;
  };

  it('accepts the shipped definition and a real yes/no question', () => {
    expect(validateDefinition(definitionFor('injunction_application')).ok).toBe(true);
    const result = validateDefinition(withShowWhen({ question: 'ex_parte_ad_interim', answer: true }));
    expect(result.ok).toBe(true);
  });

  it('reports a showWhen that names no question of this definition', () => {
    const result = validateDefinition(withShowWhen({ question: 'no_such_question', answer: true }));
    expect(result.ok).toBe(false);
    const reasons = (result.ok ? [] : (result as unknown as { errors: string[] }).errors);
    expect(reasons).toContain('invalid doctype: questions.6.showWhen.question (unknown question)');
  });

  it('reports a showWhen that names a question which is not yes/no', () => {
    const result = validateDefinition(withShowWhen({ question: 'subject_matter', answer: true }));
    expect(result.ok).toBe(false);
    const reasons = (result.ok ? [] : (result as unknown as { errors: string[] }).errors);
    expect(reasons).toContain('invalid doctype: questions.6.showWhen.question (not a yes/no question)');
  });
});
