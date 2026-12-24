import { describe, expect, it } from 'vitest';
import { evaluateQuotations, indexDraftQuotations, quotationCandidates } from './checks';
import { compareQuotation } from './quotation';

const passage = 'न्यायालय ने अभियुक्त को जमानत दी और फैसला सुनाया।';
const marker = '{{cite:a1#p1}}';

describe('a straight quotation mark right after a danda', () => {
  it('opens the quotation and checks its words', () => {
    const draft = `यह माना गया।"${passage}" ${marker}।`;
    const at = draft.indexOf(marker);
    const index = indexDraftQuotations(draft);
    const candidates = quotationCandidates(index, at);
    expect(candidates.map((quote) => quote.inner)).toEqual([passage]);
    const verdict = evaluateQuotations(candidates, [passage], false, compareQuotation, [], ['a1#p1']);
    expect(verdict).toEqual({ quotation: 'exact', firstDifferenceAt: null, doubt: false, failed: [] });
  });
});
