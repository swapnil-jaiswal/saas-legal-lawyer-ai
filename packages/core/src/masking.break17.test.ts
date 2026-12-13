// Masks a document-sized paste quickly and correctly, and records where the masker stops at a one-letter initial.
//
// The two readings this file adds to the ones beside it:
//   - a document-sized text (over half a million characters, names at a line end, a tab and a no-break space inside
//     a name, a name run together with an address separator, a Devanagari name pasted with the precomposed letters a
//     PDF carries) is masked whole, the guard is silent on it, every character outside a name is the advocate's own,
//     and unmask gives the text back in the register spelling;
//   - an initial typed for a registered first name ("M. Tandakar" for "Mirel Tandakar") is neither masked nor
//     refused: the boundary the register's spelling draws, with the way out the advocate is offered instead.
import { describe, expect, it } from 'vitest';
import type { MaskMap } from './masking';
import { buildMaskMapFromParties, findUnmasked, mask, previewMask, unmask, visibleNameParts } from './masking';

const party = (name: string, order: number, aliases: string[] = []) =>
  ({ id: `p${order}`, name, aliases, order, role: 'petitioner' as const });

// "ज़ोरवन फ़तेहपुर" typed with the precomposed letters U+095B and U+095E, as a PDF writes them. NFC decomposes each
// into a letter and a nukta, so the normalised copy of this paste is two characters longer than the paste.
const HINDI_TYPED = '\u095b\u094b\u0930\u0935\u0928 \u095e\u0924\u0947\u0939\u092a\u0941\u0930';
const HINDI = HINDI_TYPED.normalize('NFC');

const MAP: MaskMap = buildMaskMapFromParties([
  party('Mirel Tandakar', 1, ['Miru']),
  party('Zorvan Quillfeather', 2),
  party(HINDI, 3),
]);

const TOKEN = /\[\[PARTY_\d+\]\]/g;

describe('a document-sized text', () => {
  it('masks every name of a long paste, keeps the rest as typed, and comes back in the register spelling', () => {
    // What a draft of a few hundred pages really holds: a name at a line end, a name whose two words a scan set
    // apart with a tab and with a no-break space, a name joined to an address separator, a one-word alias, and a
    // Devanagari name. Every other word is ordinary filing prose.
    const prose = 'The petitioner Mirel Tandakar submits that the order of the respondent Zorvan Quillfeather dated '
      + `4 January 2024 was served on ${HINDI} and that Zorvan Quillfeather replied.\n`;
    const annexure = 'Annexure PA-1: Mirel\tTandakar, Zorvan\u00a0Quillfeather, Mirel/Tandakar, Miru and '
      + HINDI + '.\n';
    const text = (prose + annexure).repeat(2400);
    expect(text.length).toBeGreaterThan(500_000);

    const started = performance.now();
    const masked = mask(text, MAP);
    const elapsed = performance.now() - started;

    // Nine names stand in each pair of lines, and every one of them is behind a token.
    expect([...masked.matchAll(TOKEN)].length).toBe(2400 * 9);
    // The guard the relay's body passes through finds nothing in it, and no name is readable anywhere.
    expect(findUnmasked(masked, MAP)).toEqual([]);
    // No character outside a name moved: the text the model reads is the advocate's own, line ends included.
    expect(masked.split('\n').length).toBe(text.split('\n').length);
    expect(masked).toContain('Annexure PA-1: [[PARTY_1]], [[PARTY_2]], [[PARTY_1]], [[PARTY_1]] and [[PARTY_3]].');
    expect(masked).toContain(` dated 4 January 2024 was served on [[PARTY_3]] and that [[PARTY_2]] replied.`);
    // No stretched separator or tab of the paste reaches the model inside a name: each name is one token.
    expect(masked).not.toContain('\t');
    // The way back gives every character outside the names as typed; a name comes back in the register spelling,
    // so a tab, a no-break space and a slash inside a name read as the space the register writes.
    const back = (prose + 'Annexure PA-1: Mirel Tandakar, Zorvan Quillfeather, Mirel Tandakar, Mirel Tandakar and '
      + HINDI + '.\n').repeat(2400);
    expect(unmask(masked, MAP)).toBe(back);

    // A paste this long is an ordinary thing to send, not a stall. It takes a few tens of milliseconds here; the
    // bound is generous enough for a much slower machine and still catches a change that makes the work quadratic.
    expect(elapsed).toBeLessThan(5_000);
  }, 60_000);

  it('puts every preview span on the characters of the paste the caller shows, not on its normalised copy', () => {
    // The paste carries the precomposed letters, so the normalised copy the masker matches on is two characters
    // longer per name. Each span must be carried back whole to the characters of the paste, at every place the
    // earlier names shortened the masked text.
    expect(HINDI.length).toBe(HINDI_TYPED.length + 2);
    const text = `श्री ${HINDI_TYPED} ने कहा। ${HINDI_TYPED} ने कहा, और ${HINDI_TYPED} चुप रहे।`;
    const preview = previewMask(text, MAP);
    expect(preview.spans.length).toBe(3);
    expect(preview.unmaskedHits).toEqual([]);
    expect(preview.masked).toBe(mask(text, MAP));

    // Walk the paste beside the masked text: each span sits at a place in the masked text, and the name it stands
    // for is the whole name in the paste, with no letter of a word beside it taken in.
    let inText = 0;
    let inMasked = 0;
    for (const span of preview.spans) {
      expect(preview.masked.slice(span.start, span.end)).toBe(span.token);
      const at = inText + (span.start - inMasked);
      expect(text.slice(at, at + HINDI_TYPED.length)).toBe(HINDI_TYPED);
      const beside = text.slice(at + HINDI_TYPED.length, at + HINDI_TYPED.length + 1);
      expect([' ', ',']).toContain(beside);
      inText = at + HINDI_TYPED.length;
      inMasked = span.end;
    }
    expect(inText).toBeLessThan(text.length);
  }, 30_000);
});

describe('a one-letter initial for a registered first name', () => {
  it('is left as typed and never refused, and the surname it leaves is offered for hiding', () => {
    // Input: the party "Mirel Tandakar"; the text "M. Tandakar filed the reply".
    // Result today: mask leaves the text as typed and the guard reports nothing.
    // Expected, by the scope the masker is built to: the same. The register's spelling of a name is the whole name
    // ("Z. Quillfeather" as an alias holds the stop), so "M." is not the registered "Mirel" and no pattern reads it
    // as one. What the masker must not do is hide a surname somebody else may carry, and what it must do is offer
    // the advocate the word that still stands: visibleNameParts names "Tandakar" for the party, so the word can be
    // hidden before the text is sent. A test that fails here would mean a registered name left the browser whole,
    // which is a different fault from this one.
    const text = 'M. Tandakar filed the reply';
    expect(mask(text, MAP)).toBe(text);
    expect(findUnmasked(text, MAP)).toEqual([]);
    expect(visibleNameParts(mask(text, MAP), [{ id: 'pa', name: 'Mirel Tandakar', aliases: [] }]))
      .toEqual([{ partyId: 'pa', word: 'Tandakar' }]);
    // A register that does hold the initial is no gap at all: the stop is folded into the space between the words,
    // so the registered "M. Tandakar" masks the typed "M Tandakar" and the typed stop alike.
    const dotted = buildMaskMapFromParties([party('M. Tandakar', 1)]);
    expect(mask('M Tandakar filed', dotted)).toBe('[[PARTY_1]] filed');
    expect(mask('M. Tandakar filed', dotted)).toBe('[[PARTY_1]] filed');
    expect(findUnmasked(mask('M Tandakar filed', dotted), dotted)).toEqual([]);
  });
});
