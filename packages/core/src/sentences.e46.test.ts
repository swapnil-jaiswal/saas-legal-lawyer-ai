// The four faults L2 found in scan 6 46d, and the exact quotations its longer word list put in doubt. Invented words.
import { describe, expect, it } from 'vitest';
import { indexDraftQuotations } from './checks';
import { splitSentences } from './sentences';

const M = '{{cite:a1#p1}}';

describe('a Hindi title or short form holds before any name, in either script', () => {
  it.each([
    'यह डॉ. Sharma का कहना है कि नोटिस नहीं मिला।', 'यह प्रो. Quill का कहना है कि नोटिस नहीं मिला।',
    'गवाह मो. Quill को नहीं बुलाया गया।', 'यह डॉ. क्विल का कहना है कि नोटिस नहीं मिला।', 'यह रु. 500 का मामला नहीं है।',
    'याचिका सं. 45 सूचीबद्ध नहीं है।', 'पृ. 12 पर यह नहीं लिखा है।',
  ])('keeps %s whole', (text) => {
    expect(splitSentences(text)).toEqual([text]);
  });
});

it('ends after "500 रु." before a new sentence', () => {
  expect(splitSentences('उसने दिए 500 रु. वह नहीं आया।')).toEqual(['उसने दिए 500 रु.', 'वह नहीं आया।']);
});

describe('"learned APP." and "Ld. APP."', () => {
  it.each(['The reply was filed by learned APP.', 'The reply was filed by the Ld. APP.', 'Heard the learned App.'])(
    'end before a new sentence: %s', (first) => {
      for (const second of ['The witness was examined.', 'He sought time.', 'No notice was given.', 'It is not disputed.']) {
        expect(splitSentences(`${first} ${second}`)).toEqual([first, second]);
      }
    },
  );
  it.each([
    'It is not the case of the learned APP. A. K. Quill that notice was given.', 'It is not the case of the Ld. APP. I. Quill that notice was given.',
    'It is not the case of the learned APP. Quill that notice was given.', 'It is not the case of Ld. APP. that notice is required.',
    'It is not the case of the Ld. Add. Sessions Judge that notice is required.', 'The learned Add. District Judge heard the matter.',
    'The Crl. App. No. 12/2026 is listed.',
  ])('hold where the words go on: %s', (text) => {
    expect(splitSentences(text)).toEqual([text]);
  });
});

describe('"के." before an ordinary noun of court Hindi', () => {
  it.each(['दोष सिद्ध नहीं हुआ।', 'हुक्म जारी हुआ।', 'पेश नहीं हुआ।', 'दलील नहीं सुनी गई।', 'जुर्माना लगाया गया।'])(
    'ends before %s', (second) => {
      expect(splitSentences(`यह मकान मेरे पिता के. ${second}`)).toEqual(['यह मकान मेरे पिता के.', second]);
    },
  );
  it.each(['यह के. क्विल का कहना है।', 'यह एस. के. क्विल का कहना है।', 'यह के. एस. क्विल का कहना है।'])('holds before a name: %s', (text) => {
    expect(splitSentences(text)).toEqual([text]);
  });
});

describe('a plural possessive beside a quotation that ends in s', () => {
  const F = "'the order binds the parties'";
  it.each([
    `The Court held ${F} and read the tenants' notes ${M}.`, `The Court held ${F} and the tenants' notes ${M}.`,
    `The Court held ${F} and the tenants' claims ${M}.`, `The Court held ${F}, as the tenants' notes show ${M}.`,
    `The Court held ${F} against the tenants' claims ${M}.`, `The Court held ${F} under the landlords' lease ${M}.`,
    `The Court held ${F} on the tenants' notes. It sat ${M}.`, `The Court held ${F} ${M}; the tenants' notes differ.`,
    `The Court held ${F} ${M} on the tenants' records.`, `The Court held 'the order is final' on the tenants' notes ${M}.`,
    `The tenants' notes say ${F} ${M}.`, `Reading the tenants' records, the Court held ${F} ${M}.`,
  ])('leaves one closed quotation: %s', (text) => {
    const spans = indexDraftQuotations(text).spans;
    expect(spans).toHaveLength(1);
    expect(spans[0]).toMatchObject({ unclosed: false });
    expect([F, "'the order is final'"]).toContain(spans[0]?.text);
  });
  it.each(['notes', 'records', 'own case', 'use', 'other claims', 'support', 'needs', 'limits', 'mentions'])(
    "the tenants' %s inside a quotation is not its end", (rest) => {
      const quoted = `'the tenants' ${rest} must be read'`;
      expect(indexDraftQuotations(`The Court held ${quoted} ${M}.`).spans.map((span) => span.text)).toEqual([quoted]);
      // Never closed by the possessive: a quotation nobody closed is still reported as that.
      expect(indexDraftQuotations(`He referred to 'the tenants' ${rest} ${M}.`).spans.map((span) => span.unclosed)).toEqual([true]);
    },
  );
  it.each(['means that both', 'holds the field', 'states a rule', 'shows how it', 'supports the view', 'covers this case', 'notes that both',
    'means service on any one of them', 'means, in effect, that both are liable', 'holds good even today', 'covers daughters also'])(
    "a verb after the closed quotation: 'binds the parties' %s", (rest) => {
      for (const quoted of ["'binds the parties'", '\u2018binds the parties\u2019']) {
        expect(indexDraftQuotations(`The words ${quoted} ${rest} ${M}.`).spans.map((span) => [span.text, span.unclosed]))
          .toEqual([[quoted, false]]);
      }
    },
  );
  it.each([
    "'the order binds all of the landlords' and the tenants' claims fail.'",
    "'the rights of the landlords' as well as the tenants' duties.'",
    "'the order binds all of the landlords' and the tenants' claims fail'",
  ])('two possessives inside one closed quotation: %s', (quoted) => {
    expect(indexDraftQuotations(`He said ${quoted} ${M}`).spans.map((span) => span.text)).toEqual([quoted]);
  });
});
