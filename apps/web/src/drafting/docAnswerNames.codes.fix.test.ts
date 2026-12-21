// Review findings on own cite ids: paragraph refs, misspelled markers the guard recognises, typed notes under
// authorities, and masking that must never rewrite inside an own code.
import { describe, expect, it } from 'vitest';
import { emptyMatter } from '@arzi/core/matterOps';
import { maskDeep } from '@arzi/core/masking';
import { withOutgoingHidden, withRequestHidden } from './docAnswerNames';

const AUTHORITY = 'bd69b140-1a23-4905-a601-573551ef369d';
const PASSAGE = '4db0648b-aaff-4812-945a-307239908558';
const MARKER = `{{cite:${AUTHORITY}#${PASSAGE}}}`;
const PARA_ID = '12345678-1234-4123-8123-307239908558';
const PHONE = ['98765', '43210'].join('');
const ID_TAIL = '307239908558';

const requestWith = (text: string, authorities: Record<string, unknown>[] = [
  { id: AUTHORITY, title: 'Invented Board', citation: '(2001) 1 INV 1',
    passages: [{ id: PASSAGE, text: 'A dismissal without notice is void.' }] },
], paragraphId = 'p-1'): Record<string, unknown> => ({
  task: 'revise_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', matter: {}, context: [], authorities,
  current: { sectionId: 'facts', paragraphs: [{ id: paragraphId, text, factIds: [], basis: null }] },
  instruction: 'Repeat the point plainly.',
});
const hiddenOf = (request: unknown): string[] =>
  withRequestHidden({ entries: [] }, null, emptyMatter(), request).entries.map((entry) => entry.original);

describe('finding fixes for own cite ids', () => {
  it('keeps a {{para:<id>}} paragraph reference whole when its digits look like a number', () => {
    const request = requestWith(`See {{para:${PARA_ID}}} above.`, [], PARA_ID);
    const map = withRequestHidden({ entries: [] }, null, emptyMatter(), request);
    expect(map.entries).toEqual([]);
    expect(maskDeep(request, map)).toEqual(request);
  });

  it('keeps a misspelled marker the guard repairs ({{cte:...}}) whole', () => {
    const request = requestWith(`Relief {{cte:${AUTHORITY}#${PASSAGE}}} lies.`);
    const map = withRequestHidden({ entries: [] }, null, emptyMatter(), request);
    expect(map.entries).toEqual([]);
    expect(maskDeep(request, map)).toEqual(request);
  });

  it('keeps the authority ids of the matter in the request-less path', () => {
    const matter = { ...emptyMatter(),
      authorities: [{ authority: { id: AUTHORITY, title: 'Invented', citation: '(2001) 1 INV 1' },
        passages: [{ id: PASSAGE }] }],
      sections: { facts: { revisions: [{ paragraphs: [{ id: 'p-1', text: `Relief {{cte:${AUTHORITY}#${PASSAGE}}}`,
        factIds: [], basis: null }] }] } } };
    const map = withOutgoingHidden({ entries: [] }, null, matter as never, null);
    expect(map.entries).toEqual([]);
  });

  it('does not exempt a typed number that only appears in an authority note or title', () => {
    const typed = '00000000-0000-4000-8000-987654321098';
    const request = requestWith(`Account ${PHONE}. Ref ${typed}.`, [
      { id: AUTHORITY, title: `Report ${typed}`, citation: `(2001) 1 INV 1 ${PHONE}`,
        passages: [{ id: PASSAGE, text: `Note ${PHONE}` }] },
    ]);
    const hidden = hiddenOf(request).join(' | ');
    expect(hidden).toContain(PHONE);
    expect(hidden).toContain('987654321098');
    expect(hidden).not.toContain(typed);
  });

  it('hides a typed code-shaped string inside a hand-written cite marker', () => {
    const typed = '00000000-0000-0000-0000-987654321098';
    expect(hiddenOf(requestWith(`See {{cite:${typed}}} filed.`)).join(' ')).toContain('987654321098');
  });

  it('never rewrites inside an own id when the same digits stand in typed prose', () => {
    const text = `Call ${ID_TAIL}. ${MARKER}`;
    const request = requestWith(text);
    const map = withRequestHidden({ entries: [] }, null, emptyMatter(), request);
    expect(map.entries.map((entry) => entry.original)).toContain(ID_TAIL);
    const masked = maskDeep(request, map) as { current: { paragraphs: { text: string }[] } };
    const out = masked.current.paragraphs[0]?.text ?? '';
    expect(out).toContain(MARKER);
    expect(out).not.toContain(`Call ${ID_TAIL}`);
  });
});
