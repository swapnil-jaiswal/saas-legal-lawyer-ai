// Taking back a Leave: one word's left sentences in one paper are cleared, nothing else.
import { describe, expect, it } from 'vitest';
import { emptyNameChoices, readNameChoices } from '@arzi/core/nameChoices';
import { withoutLeaves } from './askAgain';

describe('withoutLeaves', () => {
  it('takes back the Leave of one word in one paper and keeps the other words and papers', () => {
    const item = { ...emptyNameChoices('c1'), papers: { d1: { sagar: ['k1', 'k2'], kamal: ['k3'] }, d2: { sagar: ['k4'] } } };
    const next = withoutLeaves(item, 'c1', 'd1', 'sagar');
    expect(readNameChoices(next)?.papers).toEqual({ d1: { kamal: ['k3'] }, d2: { sagar: ['k4'] } });
    expect(item.papers.d1.sagar).toEqual(['k1', 'k2']);
  });

  it('leaves out a paper whose last left word went, and the papers table when it was the last', () => {
    const one = { ...emptyNameChoices('c1'), papers: { d1: { sagar: ['k1'] } } };
    expect(withoutLeaves(one, 'c1', 'd1', 'sagar').papers).toBeUndefined();
  });

  it('returns the item as it was when the word was not left there', () => {
    const item = { ...emptyNameChoices('c1'), papers: { d1: { sagar: ['k1'] } } };
    expect(withoutLeaves(item, 'c1', 'd1', 'kamal')).toEqual(readNameChoices(item));
  });
});
