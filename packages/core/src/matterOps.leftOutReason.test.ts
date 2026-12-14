// A question saved and opened again keeps the reason code it was written with; an older question without one is
// read as it stands and gains no key.
import { describe, expect, it } from 'vitest';
import { emptyMatter, parseMatterBody } from './matterOps';

const AT = '2030-02-01T10:00:00Z';
const baseQuestion = {
  id: 'q1', origin: 'grounding', sectionId: 'facts', text: 'A drafted paragraph was left out.',
  factKey: null, status: 'open', answer: null, createdAt: AT, answeredAt: null,
};

describe('parseMatterBody: question reason code', () => {
  it('keeps a valid leftOutReason through a save and a read', () => {
    const m = { ...emptyMatter(), questions: [{ ...baseQuestion, leftOutReason: 'unsupported_date' }] };
    const read = parseMatterBody(m);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.matter.questions[0]?.leftOutReason).toBe('unsupported_date');
    const again = parseMatterBody(JSON.parse(JSON.stringify(read.matter)) as Record<string, unknown>);
    expect(again).toEqual(read);
  });

  it('adds no key when an old question has no code', () => {
    const read = parseMatterBody({ ...emptyMatter(), questions: [baseQuestion] });
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.matter.questions[0]).not.toHaveProperty('leftOutReason');
  });

  it('drops a code this build does not know without failing the matter', () => {
    const read = parseMatterBody({ ...emptyMatter(), questions: [{ ...baseQuestion, leftOutReason: 'invented_code' }] });
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.matter.questions[0]).not.toHaveProperty('leftOutReason');
  });
});
