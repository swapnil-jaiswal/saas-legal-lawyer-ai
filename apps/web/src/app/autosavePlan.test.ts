// The three-body rule as a pure decision. The point of these tests is what the plan does NOT do: it never carries
// the editor's body back onto fresh, because writing it there would drop fresh's text for every field both sides
// changed (the reviewer's lost "on Tuesday"). A copy plan is a copy plan and nothing else.
import { describe, expect, it } from 'vitest';
import { emptyMatter } from '@arzi/core/matterOps';
import { planRefusedSave } from './autosavePlan';

const body = (over: Record<string, unknown> = {}): Record<string, unknown> => ({ ...emptyMatter(), ...over });
const base = { body: body({ bareFacts: 'the base text' }) };

describe('planRefusedSave', () => {
  it('adopts fresh when the screen still holds the base body', () => {
    expect(planRefusedSave({ base, fresh: { body: body({ bareFacts: 'saved elsewhere' }) },
      screen: body({ bareFacts: 'the base text' }) })).toEqual({ action: 'adopt' });
  });

  it('adopts fresh when both sides wrote the same body', () => {
    expect(planRefusedSave({ base, fresh: { body: body({ bareFacts: 'both wrote this' }) },
      screen: body({ bareFacts: 'both wrote this' }) })).toEqual({ action: 'adopt' });
  });

  it('writes the screen body on fresh versions when only the meta or the versions moved', () => {
    expect(planRefusedSave({ base, fresh: { body: body({ bareFacts: 'the base text' }) },
      screen: body({ bareFacts: 'typed during a sync' }) })).toEqual({ action: 'rebase' });
  });

  it('plans one copy, with no body for the caller to write over fresh, when both sides changed one field', () => {
    const plan = planRefusedSave({ base, fresh: { body: body({ bareFacts: 'The notice was delivered on Tuesday' }) },
      screen: body({ bareFacts: 'The notice was delivered by hand' }) });
    expect(plan).toEqual({ action: 'copy' });
    // Nothing on the plan carries a body: fresh cannot be written from it.
    expect(Object.keys(plan)).toEqual(['action']);
  });

  it('plans one copy when the two sides changed different fields, and still writes nothing over fresh', () => {
    expect(planRefusedSave({ base, fresh: { body: body({ reliefSought: 'written elsewhere' }) },
      screen: body({ bareFacts: 'mine' }) })).toEqual({ action: 'copy' });
  });
});
