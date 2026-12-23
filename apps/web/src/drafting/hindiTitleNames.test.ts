// The pass that adds Devanagari names after Hindi titles is additive: for every generated input the hidden result holds
// every character the earlier passes hide, it never refuses where the earlier passes send, and unmaskDeep restores the
// request exactly. Invented names only.
import { describe, expect, it } from 'vitest';
import { emptyMatter } from '@arzi/core/matterOps';
import { buildMaskMapFromParties, maskDeep, unmaskDeep } from '@arzi/core/masking';
import type { MaskMap } from '@arzi/core/masking';
import { withRequestHidden, withRequestHiddenBase } from './docAnswerNames';
import { buildOutgoing } from './outgoing';
import { hindiTitleNames, withHindiTitleHidden } from './hindiTitleNames';

const LATIN_FIRST = ['Torvik', 'Mirel', 'Zorvan', 'Pelsar', 'Ondrek', 'Bramil', 'Imra', 'Kavel'];
const LATIN_SURNAMES = ['Quillfeather', 'Tandakar', 'Bhandry', 'Ghumro', 'Valvi', 'Korwa', 'Service', 'Tax', 'Nagar', 'Gautam'];
const HINDI_FULL = ['ज़ोरवन क्विलफ़ेदर', 'मिरेल टंडाकर', 'टोरविक भंडरी', 'पेल्सर घुमरो', 'ओंद्रेक वाल्वी', 'ब्रामिल कोरवा'];
const HINDI_SINGLE = ['ज़ोरवन', 'मिरेल', 'टोरविक', 'पेल्सर', 'ओंद्रेक', 'ब्रामिल'];
const TITLES = ['श्री', 'श्रीमती', 'सुश्री', 'कुमारी', 'डॉ.', 'श्रीमान', 'स्व.', 'अधिवक्ता'];

const makeRandom = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
};

interface Generated { text: string; register: string[] }

const generate = (index: number): Generated => {
  const random = makeRandom(1000 + index * 7919);
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(random() * list.length)] as T;
  const first = pick(LATIN_FIRST);
  const second = pick(LATIN_FIRST);
  const surname = pick(LATIN_SURNAMES);
  const register: string[] = ['Zorvan Board through Mirel Tandakar'];
  const shapes: (() => string)[] = [
    () => `The tenant is ${first}\n${surname} and he paid rent on 12-03-2024.`,
    () => `${first} ${surname}\n${second} Service\nZorvan Quillfeather\nPelsar Tax paid the fee.`,
    () => `${first} ${surname}, Advocate. Will Orvane signed the deed.`,
    () => `${first} ${surname}, Judge. May Orvane signed the deed.`,
    () => `${first} ${surname} said will sign the deed and may send the notice.`,
    () => `The ${first} sErViCe and ${second} tAx met ${pick(LATIN_FIRST)} nAgAr beside ${surname} gAuTaM.`,
    () => `The group 4411223344 was repeated as 4411223344 and 5522334455 on the list.`,
    () => `Zorvan Board through Mirel Tandakar wrote on 4 May 2023 and again on 12-03-2024.`,
    () => `${pick(TITLES)} ${pick(HINDI_FULL)} ${pick(['ने', 'को', 'द्वारा', 'और'])} ${pick(HINDI_SINGLE)} ने सूचना दी।`,
    () => `${pick(TITLES)} ${pick(HINDI_FULL)}, ${pick(TITLES)} ${pick(HINDI_SINGLE)} पुत्र ${pick(HINDI_FULL)} निवासी ${first}`,
    () => `${pick(TITLES)} ${pick(HINDI_FULL)}।\n${pick(TITLES)} ${pick(HINDI_SINGLE)} ने कहा।`,
    () => `${pick(TITLES)} ${pick(HINDI_SINGLE)}\n${pick(HINDI_FULL)} ${first} ${surname} will sign.`,
  ];
  const shape = shapes[index % shapes.length] as () => string;
  const text = shape();
  // Some names of the text are in the register of this input and some are not, as an advocate's register varies.
  register.push(random() < 0.5 ? first : `${first} ${surname}`);
  if (text.includes('Will Orvane') && random() < 0.7) register.push('Will Orvane');
  if (index % shapes.length === 4) register.push('Will Orvane');
  if (text.includes('May Orvane') && random() < 0.5) register.push('May Orvane');
  if (random() < 0.3) register.push(pick(HINDI_FULL));
  return { text, register };
};

/** The spans of the original text that a masked text replaces with tokens, aligned character for character. */
const hiddenSpans = (original: string, masked: string): [number, number][] => {
  const parts: string[] = [];
  let last = 0;
  for (const match of masked.matchAll(/\[\[PARTY_\d+\]\]/gu)) {
    const at = match.index ?? 0;
    parts.push(masked.slice(last, at));
    last = at + match[0].length;
  }
  parts.push(masked.slice(last));
  const memo = new Map<string, [number, number][] | null>();
  const align = (part: number, at: number): [number, number][] | null => {
    if (!original.startsWith(parts[part] as string, at)) return null;
    const end = at + (parts[part] as string).length;
    if (part === parts.length - 1) return end === original.length ? [] : null;
    const key = `${String(part)}:${String(at)}`;
    if (memo.has(key)) return memo.get(key) ?? null;
    let found: [number, number][] | null = null;
    for (let next = end + 1; next <= original.length; next += 1) {
      const rest = align(part + 1, next);
      if (rest !== null) {
        found = [[end, next], ...rest];
        break;
      }
    }
    memo.set(key, found);
    return found;
  };
  const spans = align(0, 0);
  if (spans === null) throw new Error('masked text does not align with its original');
  return spans;
};

const covered = (spans: readonly [number, number][], length: number): boolean[] => {
  const mark = new Array<boolean>(length).fill(false);
  for (const [start, end] of spans) for (let at = start; at < end; at += 1) mark[at] = true;
  return mark;
};

describe('Devanagari names after Hindi titles are added to the hidden entries', () => {
  it('keeps every character the earlier passes hide and restores the request on 2,000 generated inputs', () => {
    let compared = 0;
    let earlierSends = 0;
    let addedByName = 0;
    for (let index = 0; index < 2000; index += 1) {
      const input = generate(index);
      const parties = input.register.map((name, order) => ({
        id: `p${String(order + 1)}`, role: 'petitioner' as const, order: order + 1, name, aliases: [], description: '',
      }));
      const base = buildMaskMapFromParties(parties);
      const request = { task: 'extract', matterId: 'm-1', requestId: 'r-1', maskedText: input.text };
      const matter = emptyMatter();
      const earlierMap: MaskMap = withRequestHiddenBase(base, null, matter, request);
      const newMap: MaskMap = withRequestHidden(base, null, matter, request);

      const earlierMasked = (maskDeep(request, earlierMap) as { maskedText: string }).maskedText;
      const newMasked = (maskDeep(request, newMap) as { maskedText: string }).maskedText;
      const earlierSpans = hiddenSpans(input.text, earlierMasked);
      const newSpans = hiddenSpans(input.text, newMasked);
      const newMark = covered(newSpans, input.text.length);
      for (const [start, end] of earlierSpans) {
        for (let at = start; at < end; at += 1) {
          expect(newMark[at], `input ${String(index)}: position ${String(at)} is hidden by the earlier path`).toBe(true);
        }
      }
      const restoredNew = unmaskDeep(maskDeep(request, newMap), newMap) as typeof request;
      const restoredEarlier = unmaskDeep(maskDeep(request, earlierMap), earlierMap) as typeof request;
      // The new path restores every entry it adds and is never further from the input than the earlier path.
      expect(restoredNew, `input ${String(index)}: restore`).toEqual(restoredEarlier);
      if (restoredEarlier.maskedText === input.text) expect(restoredNew.maskedText).toBe(input.text);

      const earlierBuilt = buildOutgoing('model', request as never, earlierMap);
      const newBuilt = buildOutgoing('model', request as never, newMap);
      if (earlierBuilt.ok) {
        earlierSends += 1;
        expect(newBuilt.ok, `input ${String(index)}: new path refused a text the earlier path sends`).toBe(true);
      }
      if (newMasked !== earlierMasked) addedByName += 1;
      compared += 1;
    }
    expect(compared).toBe(2000);
    expect(earlierSends).toBeGreaterThan(1500);
    expect(addedByName).toBeGreaterThan(100);
  }, 60_000);

  it('adds the run after a Hindi title and stops at punctuation, function words and a line end', () => {
    expect(hindiTitleNames('श्री ज़ोरवन क्विलफ़ेदर ने कहा।')).toEqual(['ज़ोरवन क्विलफ़ेदर']);
    expect(hindiTitleNames('श्रीमती मिरेल टंडाकर, सुश्री टोरविक भंडरी।')).toEqual(['मिरेल टंडाकर', 'टोरविक भंडरी']);
    expect(hindiTitleNames('डॉ. पेल्सर घुमरो उपस्थित थे।')).toEqual(['पेल्सर घुमरो']);
    expect(hindiTitleNames('अधिवक्ता ओंद्रेक वाल्वी ने कहा।')).toEqual(['ओंद्रेक वाल्वी']);
    expect(hindiTitleNames('स्व. ब्रामिल कोरवा पुत्र ज़ोरवन')).toEqual(['ब्रामिल कोरवा']);
    expect(hindiTitleNames('कुमारी ब्रामिल\nज़ोरवन ने कहा।')).toEqual(['ब्रामिल']);
    expect(hindiTitleNames('श्री ज़ोरवन और मिरेल ने कहा।')).toEqual(['ज़ोरवन']);
    expect(hindiTitleNames('श्रीमान जी ने कहा।')).toEqual([]);
  });

  it('leaves a one-word name after a Hindi title as typed', () => {
    // A map entry hides the word everywhere it stands, so this pass does not add one-word names: hiding one
    // would also hide the same word where it is an ordinary word (see the boundary case in the next test).
    const parties = [{ id: 'p1', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }];
    const text = 'डॉ. ज़ोरवन ने कहा। स्व. मिरेल आए।';
    const request = { task: 'extract', matterId: 'm-1', requestId: 'r-1', maskedText: text };
    const base = buildMaskMapFromParties(parties);
    const earlier = withRequestHiddenBase(base, null, emptyMatter(), request);
    const next = withRequestHidden(base, null, emptyMatter(), request);
    expect(earlier.entries.some((entry) => entry.original === 'ज़ोरवन')).toBe(false);
    expect(next.entries.some((entry) => entry.original === 'ज़ोरवन')).toBe(false);
    expect(earlier.entries.some((entry) => entry.original === 'मिरेल')).toBe(false);
    expect(next.entries.some((entry) => entry.original === 'मिरेल')).toBe(false);
    for (const entry of earlier.entries) expect(next.entries.some((other) => other.token === entry.token && other.original === entry.original)).toBe(true);
    const masked = (maskDeep(request, next) as { maskedText: string }).maskedText;
    expect(masked).toBe(text);
    expect(buildOutgoing('model', request as never, next).ok).toBe(true);
  });

  const AFTER_TITLE_WORDS = ['महोदय', 'महोदया', 'जी', 'श्रीमान', 'साहब', 'साहिबान', 'गण',
    'पीठ', 'नियुक्त', 'लघुवाद', 'प्रथम', 'फीस', 'सीमांकन'];

  it('never reads an honorific, collective or court word as a name', () => {
    for (const word of AFTER_TITLE_WORDS) {
      expect(hindiTitleNames(`न्यायाधीश ${word} ने कहा।`), word).toEqual([]);
      expect(hindiTitleNames(`न्यायाधीश ${HINDI_FULL[0] as string} ${word} ने कहा।`), word).toEqual([HINDI_FULL[0]]);
    }
    expect(hindiTitleNames('श्री महोदय ने कहा।')).toEqual([]);
    expect(hindiTitleNames('अधिवक्ता महोदय ने कहा।')).toEqual([]);
    expect(hindiTitleNames('मुंसिफ महोदय ने कहा।')).toEqual([]);
    expect(hindiTitleNames('न्यायाधीश महोदय महोदया जी श्रीमान साहब साहिबान गण ने कहा।')).toEqual([]);
  });

  it('leaves every honorific, collective and court word as typed in the request map', () => {
    const parties = [{ id: 'p1', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }];
    for (const word of AFTER_TITLE_WORDS) {
      const text = `न्यायाधीश ${word} ने कहा।`;
      const request = { task: 'extract', matterId: 'm-1', requestId: 'r-1', maskedText: text };
      const base = buildMaskMapFromParties(parties);
      const earlier = withRequestHiddenBase(base, null, emptyMatter(), request);
      const next = withRequestHidden(base, null, emptyMatter(), request);
      expect((maskDeep(request, next) as { maskedText: string }).maskedText, word).toBe(text);
      expect(next.entries.length, word).toBe(earlier.entries.length);
      expect(buildOutgoing('model', request as never, next).ok, word).toBe(true);
    }
    const dummy = buildMaskMapFromParties(parties);
    const texts = ['श्री महोदय ने कहा।', 'न्यायाधीश महोदय ने कहा।', 'अधिवक्ता मीरा कुमार महोदय ने कहा।'];
    const kept = withHindiTitleHidden(dummy, texts);
    expect(kept.entries.filter((entry) => entry.hidden === true).map((entry) => entry.original)).toEqual(['मीरा कुमार']);
  });

  it('does not hide a one-word name after a title where the same word stands as an ordinary word', () => {
    const parties = [{ id: 'p1', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }];
    const text = 'अधिवक्ता सीमा ने सीमा विवाद में कहा।';
    const request = { task: 'extract', matterId: 'm-1', requestId: 'r-1', maskedText: text };
    const base = buildMaskMapFromParties(parties);
    expect(hindiTitleNames(text)).toEqual(['सीमा']);
    const next = withRequestHidden(base, null, emptyMatter(), request);
    expect(next.entries.some((entry) => entry.original === 'सीमा')).toBe(false);
    expect((maskDeep(request, next) as { maskedText: string }).maskedText).toBe(text);
    expect(buildOutgoing('model', request as never, next).ok).toBe(true);
  });

  it('hides a two-or-more-word name after a title everywhere the whole name stands', () => {
    const parties = [{ id: 'p1', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }];
    const text = 'श्री ज़ोरवन क्विलफ़ेदर ने कहा। ज़ोरवन क्विलफ़ेदर आए।';
    const request = { task: 'extract', matterId: 'm-1', requestId: 'r-1', maskedText: text };
    const base = buildMaskMapFromParties(parties);
    const next = withRequestHidden(base, null, emptyMatter(), request);
    const masked = (maskDeep(request, next) as { maskedText: string }).maskedText;
    expect(masked).not.toContain('ज़ोरवन');
    expect(masked).not.toContain('क्विलफ़ेदर');
    expect(buildOutgoing('model', request as never, next).ok).toBe(true);
    expect(unmaskDeep(maskDeep(request, next), next)).toEqual(request);
  });

  it('sends both repeated title-name texts and leaves the entry out where it would be read beside the map phrase', () => {
    const parties = [{ id: 'p1', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }];
    for (const text of ['मोहन देवी श्री मोहन देवी', 'गवाह: कमल यादव श्री कमल यादव Delhi']) {
      const request = { task: 'extract', matterId: 'm-1', requestId: 'r-1', maskedText: text };
      const base = buildMaskMapFromParties(parties);
      const earlier = withRequestHiddenBase(base, null, emptyMatter(), request);
      const next = withRequestHidden(base, null, emptyMatter(), request);
      expect(buildOutgoing('model', request as never, earlier).ok, text).toBe(true);
      expect(buildOutgoing('model', request as never, next).ok, text).toBe(true);
      const added = next.entries
        .filter((entry) => entry.hidden === true && !earlier.entries.some((held) => held.token === entry.token && held.original === entry.original))
        .map((entry) => entry.original);
      expect(added, text).toEqual([]);
      expect((maskDeep(request, next) as { maskedText: string }).maskedText, text)
        .toBe((maskDeep(request, earlier) as { maskedText: string }).maskedText);
      expect(unmaskDeep(maskDeep(request, next), next), text).toEqual(request);
    }
  });

  it('hides the rest of a name whose start an earlier entry already hides', () => {
    const parties = [{ id: 'p1', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }];
    const text = 'श्री ज़ोरवन क्विलफ़ेदर।';
    const request = { task: 'extract', matterId: 'm-1', requestId: 'r-1', maskedText: text };
    const base = buildMaskMapFromParties(parties);
    const earlier = withRequestHiddenBase(base, null, emptyMatter(), request);
    const next = withRequestHidden(base, null, emptyMatter(), request);
    const earlierMasked = (maskDeep(request, earlier) as { maskedText: string }).maskedText;
    const nextMasked = (maskDeep(request, next) as { maskedText: string }).maskedText;
    expect(earlierMasked).toContain('क्विलफ़ेदर');
    expect(nextMasked).toMatch(/^\[\[PARTY_\d+\]\]।$/u);
    expect(unmaskDeep(maskDeep(request, next), next)).toEqual(request);
  });
});
