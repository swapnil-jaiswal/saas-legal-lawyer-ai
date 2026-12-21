// The app's own codes stand inside a drafted text as citation markers. Their digits are never read as a phone or an
// identity number, so the marker and the passage it names reach the model unchanged, while a real number is hidden.
import { describe, expect, it } from 'vitest';
import { emptyMatter } from '@arzi/core/matterOps';
import { maskDeep } from '@arzi/core/masking';
import { withOutgoingHidden, withRequestHidden } from './docAnswerNames';

const AUTHORITY = 'bd69b140-1a23-4905-a601-573551ef369d';
const PASSAGE = '4db0648b-aaff-4812-945a-307239908558';
const MARKER = `{{cite:${AUTHORITY}#${PASSAGE}}}`;
const AADHAAR = ['3072', '3990', '8558'].join(' ');
const PHONE = ['98765', '43210'].join('');

const requestWith = (text: string, authorities: Record<string, unknown>[] = [
  { id: AUTHORITY, title: 'Invented Board', citation: '(2001) 1 INV 1',
    passages: [{ id: PASSAGE, text: 'A dismissal without notice is void.' }] },
]): Record<string, unknown> => ({
  task: 'revise_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', matter: {}, context: [],
  authorities,
  current: { sectionId: 'facts', paragraphs: [{ id: 'p-1', text, factIds: [], basis: null }] },
  instruction: 'Repeat the point plainly.',
});
const hiddenOf = (request: unknown): string[] =>
  withRequestHidden({ entries: [] }, null, emptyMatter(), request).entries.map((entry) => entry.original);

describe('the codes of the app in a request', () => {
  it('leaves a citation marker and its passage as they are when the code ends in twelve digits', () => {
    const request = requestWith(`She was dismissed. ${MARKER}`);
    const map = withRequestHidden({ entries: [] }, null, emptyMatter(), request);
    expect(map.entries).toEqual([]);
    expect(maskDeep(request, map)).toEqual(request);
  });

  it('still hides a phone and an identity number beside the marker', () => {
    const hidden = hiddenOf(requestWith(`Call ${PHONE}. ${MARKER} Her number is ${AADHAAR}.`)).join(' | ');
    expect(hidden).toContain(PHONE);
    expect(hidden.replace(/\D/g, '')).toContain(AADHAAR.replace(/\D/g, ''));
  });

  it('hides a marker with a digit-ending uuid no authority lists, and keeps one the matter lists', () => {
    const ownAuthority = '00000000-0000-4000-8000-123456789012';
    const ownPassage = '11111111-2222-4333-8444-555555555566';
    const text = `She was dismissed. {{cite:${ownAuthority}#${ownPassage}}}`;
    const request = requestWith(text, []);
    const map = withRequestHidden({ entries: [] }, null, emptyMatter(), request);
    expect(map.entries.length).toBeGreaterThan(0);
    expect(maskDeep(request, map)).not.toEqual(request);
    const matter = { ...emptyMatter(),
      authorities: [{ authority: { id: ownAuthority, title: 'Invented', citation: '(2001) 1 INV 1' },
        passages: [{ id: ownPassage }] }] };
    const known = withOutgoingHidden({ entries: [] }, null, matter as never, null);
    expect(known.entries).toEqual([]);
  });

  it('keeps an authority id from the request list whole', () => {
    const ownAuthority = '00000000-0000-4000-8000-123456789012';
    const text = `The order of ${ownAuthority} is relied on. ${MARKER}`;
    const request = requestWith(text, [
      { id: ownAuthority, title: 'Invented Board', citation: '(2001) 1 INV 1', passages: [{ id: PASSAGE, text: 'Void.' }] },
    ]);
    const map = withRequestHidden({ entries: [] }, null, emptyMatter(), request);
    expect(map.entries).toEqual([]);
    expect(maskDeep(request, map)).toEqual(request);
  });

  it('hides the number in a free-typed code-shaped string that is no id of the app', () => {
    const typed = '00000000-0000-0000-0000-987654321098';
    expect(hiddenOf(requestWith(`Ref ${typed}.`)).join(' ')).toContain('987654321098');
  });

  it('reads a number that only stands near a code or in a broken one', () => {
    for (const text of [`${AUTHORITY} ${PHONE}`, `{{cite:${PHONE}}}`, `a601-${PHONE}`]) {
      expect(hiddenOf(requestWith(text)).join(' '), text).toContain(PHONE);
    }
  });
});
