// Possible names left in clear in document answers and confirmed facts: single first names, lower-case names and
// Devanagari single names are marked, while ordinary words, legal phrases, courts, Acts, months, section lists and
// abbreviations are not. The word list is the project's own; a word already hidden or in the register is skipped.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties, maskDeep, unmaskDeep } from './masking';
import { findPossibleNames, findPossibleNamesIn, MAX_POSSIBLE_NAME_MARKS } from './possibleNames';

const names = (text: string, exclude?: string[]): string[] =>
  findPossibleNames(text, exclude === undefined ? {} : { exclude }).names;

describe('possible names in the advocate text', () => {
  it('marks a single first name in the middle of a sentence and nothing ordinary', () => {
    expect(names('The heir is Ramesh today.')).toEqual(['Ramesh']);
  });

  it('marks a lower-case full name word by word', () => {
    expect(names('the heir is zorvax quillby today.')).toEqual(['zorvax', 'quillby']);
  });

  it('marks a Hindi single name beside a cue and leaves the Hindi words around it', () => {
    // Rule (d): a Devanagari name is marked only beside a cue or before ने (or another postposition the text names).
    expect(names('श्री रमेश आज आदेश')).toEqual(['रमेश']);
  });

  it('marks a Hindi name before ने and leaves the ordinary words alone', () => {
    expect(names('रमेश ने दीवार तोड़ दी')).toEqual(['रमेश']);
  });

  it('marks the same word once, whatever its case and however often it appears', () => {
    const found = findPossibleNames('Ramesh paid Ramesh and ramesh signed.');
    expect(found.names).toEqual(['Ramesh']);
    expect(found.total).toBe(1);
  });

  it('never marks a word already hidden or in the register', () => {
    expect(names('The heir is Ramesh today.', ['Ramesh'])).toEqual([]);
    const map = buildMaskMapFromParties([
      { id: 'pa', order: 1, name: 'Zorvan Quillfeather', aliases: ['Ramesh'] },
    ]);
    const excluded = map.entries.map((entry) => entry.original);
    expect(names('The heir is Ramesh today; Zorvan signed.', excluded)).toEqual([]);
  });

  it('does not mark tokens of the app', () => {
    expect(names('The heir is [[PARTY_1]] today.')).toEqual([]);
  });

  it('leaves "without prejudice" and "ex parte" in clear', () => {
    expect(names('The notice is without prejudice and the relief is ex parte today.')).toEqual([]);
  });

  it('leaves a section list and a case reference in clear', () => {
    expect(names('Sections 65, 66, 67, 72 and 79 of the Act apply in WP 1234/2024 and CPC Order 7.')).toEqual([]);
  });

  it('leaves the rupee marks out of the possible names', () => {
    expect(names('Rs. 5,000 was paid by Ram Prakash')).toEqual(['Ram', 'Prakash']);
    expect(names('The fee was Rs. 5,000 paid by Ram Prakash.')).toEqual(['Ram', 'Prakash']);
    expect(names('The fee was Rs. 5,000 and Rs. 5,000 was paid by Ram Prakash.')).toEqual(['Ram', 'Prakash']);
    expect(names('The fee of INR 5,000 was paid by Ram Prakash.')).toEqual(['Ram', 'Prakash']);
    expect(names('The fee of Re. 5,000 was paid by Ram Prakash.')).toEqual(['Ram', 'Prakash']);
    expect(names('The fee of Rupees 5,000 was paid by Ram Prakash.')).toEqual(['Ram', 'Prakash']);
  });

  it('asks about a person whose surname is Re or Rs', () => {
    expect(names('I spoke with Re yesterday.')).toEqual(['Re']);
    expect(names('I spoke with Rs yesterday.')).toEqual(['Rs']);
  });

  it('keeps Re and Rs out of the names only before a number', () => {
    expect(names('The fee was Re 1 paid by Ram')).toEqual(['Ram']);
    expect(names('The fee was Re. 1/- paid by Ram')).toEqual(['Ram']);
    expect(names('The fee was Rs. 5,000 paid by Ram')).toEqual(['Ram']);
    expect(names('The fee was Rs.5000 paid by Ram')).toEqual(['Ram']);
    expect(names('The fee was Rs. ५,००० paid by Ram')).toEqual(['Ram']);
    // As at ec33671d: without a number they are judged like any other word.
    expect(names('Re: Ram Prakash')).toEqual(['Re', 'Ram', 'Prakash']);
    expect(names('In Re: Ram Prakash')).toEqual(['Re', 'Ram', 'Prakash']);
  });

  it('leaves courts, Acts, months and known places in clear', () => {
    expect(names('The Allahabad High Court heard the Hindu Succession Act matter in January in Lucknow.')).toEqual([]);
  });

  it('shows at most 20 marks and says how many more there are', () => {
    const words = Array.from({ length: 25 }, (_, index) => `Zorvax${String.fromCharCode(97 + index)}`).join(' ');
    const found = findPossibleNames(words);
    expect(found.names).toHaveLength(MAX_POSSIBLE_NAME_MARKS);
    expect(found.total).toBe(25);
    expect(found.more).toBe(5);
  });

  it('reads several texts in order, each word once', () => {
    // Rule (c): a lower-case Latin name is marked only after a cue such as "heir is".
    const found = findPossibleNamesIn(['The heir is Ramesh today.', 'The heir is zorvax today.']);
    expect(found.names).toEqual(['Ramesh', 'zorvax']);
    expect(found.total).toBe(2);
    expect(found.more).toBe(0);
  });

  it('marks a sentence-start name only when the next word fits a name', () => {
    expect(names('Ramesh is the heir.')).toEqual(['Ramesh']);
    expect(names('Sunita and her brother Anil live in the house.')).toEqual(['Sunita', 'Anil']);
    expect(names('Meena went home and locked the door.')).toEqual([]);
  });

  it('marks a lower-case Latin word only after a cue, and stops at the word list', () => {
    expect(names('the heir is zorvax quillby today.')).toEqual(['zorvax', 'quillby']);
    expect(names('ramesh purchased the plot and signed the deed.')).toEqual([]);
  });

  it('marks Devanagari only beside a cue or before ने', () => {
    expect(names('उसने दीवार को तोड़ा और घर छोड़ दिया')).toEqual([]);
    expect(names('गवाह सुनील ने कहा कि उसने घर छोड़ दिया')).toEqual(['सुनील']);
  });

  it('never throws on hostile text and stays quick on 20,000 words', () => {
    const hostile = '\ud800 [[PARTY_1]] \u200d \u0301 \ud83d\ude00 [[PARTY_99999]';
    expect(() => findPossibleNames(hostile)).not.toThrow();
    const sentence = 'The heir is Ramesh today. ';
    const long = sentence.repeat(4000);
    expect(long.trim().split(/\s+/u)).toHaveLength(20000);
    const started = Date.now();
    const found = findPossibleNames(long);
    expect(found.names).toEqual(['Ramesh']);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe('a hidden possible name is restored whole in the reply', () => {
  it('masks every occurrence in the request and puts the word back on the way back', () => {
    const map = buildMaskMapFromParties([
      { id: 'pa', order: 1, name: 'Zorvan Quillfeather', aliases: [] },
      { id: 'ph', order: 2, name: 'Ramesh', aliases: [], hidden: true },
    ]);
    const sent = maskDeep({ text: 'The heir is Ramesh and Ramesh signed.' }, map) as { text: string };
    expect(sent.text).not.toContain('Ramesh');
    expect(sent.text).toContain('[[PARTY_2]]');
    const reply = unmaskDeep({ text: 'The heir is [[PARTY_2]] and [[PARTY_2]] signed.' }, map) as { text: string };
    expect(reply.text).toBe('The heir is Ramesh and Ramesh signed.');
  });
});
