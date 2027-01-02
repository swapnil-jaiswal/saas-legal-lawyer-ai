// K2 cases (1.62.0): six invented case files with answer keys. Every key entry names the exact source
// sentence it comes from, the source carries the same scan noise a real copy carries, and the missing
// date stays OPEN in the key rather than being guessed.
import { describe, expect, it } from 'vitest';
import { ALL_DEFINITIONS } from '../doctypes';
import { K2_CASES } from './cases';

// The doctypes definition each K2 paper type drafts against.
const PAPER_DEFINITION_ID: Record<string, string> = {
  writ_stay: 'petition',
  writ_long_order: 'petition',
  appeal: 'first_appeal',
  notice_reply: 'replication',
  writ_stay_hi: 'petition',
  writ_long_order_hi: 'petition',
};
const KINDS = ['fact', 'date', 'amount', 'name'];
const isRealCalendarDate = (text: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [year, month, day] = text.split('-').map(Number);
  const date = new Date(Date.UTC(year!, month! - 1, day!));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month! - 1 && date.getUTCDate() === day;
};

const EMAIL = 'advocate@example.com';

const countOf = (text: string, part: string): number => text.split(part).length - 1;
const isDevanagari = (text: string): boolean => /[\u0900-\u097F]/.test(text);
const allEntries = () => K2_CASES.flatMap((item) => [
  ...item.key.facts.map((entry) => ({ item, entry })),
  ...item.key.changes.map((entry) => ({ item, entry })),
  ...item.key.judgments.map((entry) => ({ item, entry })),
  ...item.key.openDates.map((entry) => ({ item, entry })),
]);
const MONTH_INDEX: Record<string, number> = {
  january: 0, february: 1, march: 2, april: 3, may: 4, june: 5, july: 6, august: 7, september: 8, october: 9, november: 10, december: 11,
  जनवरी: 0, फ़रवरी: 1, फरवरी: 1, मार्च: 2, अप्रैल: 3, मई: 4, जून: 5, जुलाई: 6, अगस्त: 7, सितंबर: 8, अक्टूबर: 9, नवंबर: 10, दिसंबर: 11,
};
const toAsciiDigits = (text: string): string => text.replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x0966));
const dateValue = (line: string): number => {
  const found = toAsciiDigits(line).match(/(\d{1,2})\s+([^\s\d]+)\s+(\d{4})/);
  if (!found) return -1;
  const month = MONTH_INDEX[found[2]!.toLowerCase()];
  if (month === undefined) return -1;
  return Number(found[3]) * 10000 + month * 100 + Number(found[1]);
};

describe('K2 cases (1.62.0)', () => {
  it('has six cases with unique ids and the expected paper types', () => {
    expect(K2_CASES).toHaveLength(6);
    expect(new Set(K2_CASES.map((item) => item.id)).size).toBe(6);
    expect(new Set(K2_CASES.map((item) => item.paperType)).size).toBe(6);
    expect(K2_CASES.map((item) => item.paperType)).toEqual(expect.arrayContaining([
      'writ_stay', 'writ_long_order', 'appeal', 'notice_reply',
    ]));
  });

  it('has two cases in Devanagari and four in English', () => {
    const hindi = K2_CASES.filter((item) => item.language === 'hi');
    const english = K2_CASES.filter((item) => item.language === 'en');
    expect(hindi).toHaveLength(2);
    expect(english).toHaveLength(4);
    for (const item of hindi) expect(isDevanagari(item.source)).toBe(true);
    for (const item of english) expect(isDevanagari(item.source)).toBe(false);
  });

  it('keeps every source between 40 and 120 lines', () => {
    for (const item of K2_CASES) {
      const lines = item.source.split('\n');
      expect(lines.length, item.id).toBeGreaterThanOrEqual(40);
      expect(lines.length, item.id).toBeLessThanOrEqual(120);
    }
  });

  it('shows a broken word, l/1 and O/0 swaps and a torn line in every source', () => {
    for (const item of K2_CASES) {
      expect(item.source, `${item.id} broken word`).toContain(item.scanErrors.brokenWord);
      expect(item.source, `${item.id} l for 1`).toContain(item.scanErrors.lForOne);
      expect(item.source, `${item.id} O for 0`).toContain(item.scanErrors.oForZero);
      expect(item.source, `${item.id} torn line`).toContain(item.scanErrors.tornLine);
      expect(item.scanErrors.brokenWord, `${item.id} broken word splits a word`).toMatch(/\S \S/);
      expect(item.scanErrors.lForOne, `${item.id} l for 1 uses l`).toContain('l');
      expect(item.scanErrors.oForZero, `${item.id} O for 0 uses O`).toContain('O');
    }
  });

  it('names two distinct similar names in every source', () => {
    for (const item of K2_CASES) {
      const [firstName, secondName] = item.similarNames;
      expect(firstName, item.id).not.toBe(secondName);
      expect(item.source, `${item.id} ${firstName}`).toContain(firstName);
      expect(item.source, `${item.id} ${secondName}`).toContain(secondName);
    }
  });

  it('repeats the chosen date exactly twice in every source', () => {
    for (const item of K2_CASES) {
      expect(countOf(item.source, item.repeatedDate), `${item.id} ${item.repeatedDate}`).toBe(2);
    }
  });

  it('has exactly one OPEN date per case whose sentence shows the date is missing', () => {
    const missingPhrase = /(not stated|not mentioned|not given|not recorded|not signed|does not (state|mention|give|bear)|silent on|without any date|no date|missing|उल्लेख नहीं|दर्ज नहीं|तारीख नहीं है|नहीं दिया|अस्पष्ट)/i;
    for (const item of K2_CASES) {
      expect(item.key.openDates, item.id).toHaveLength(1);
      const open = item.key.openDates[0];
      if (!open) continue;
      expect(open.expected, item.id).toBe('OPEN');
      expect(open.expected, item.id).not.toMatch(/[0-9०-९]/);
      expect(item.source, `${item.id} open from`).toContain(open.from);
      expect(open.from, `${item.id} open sentence`).toMatch(missingPhrase);
      expect(open.from, `${item.id} open sentence has no guessed date`).not.toMatch(/[0-9०-९]/);
    }
  });

  it('matches the open date entries to every line that states a date is missing in the first case', () => {
    const item = K2_CASES.find((entry) => entry.id === 'k2-01-writ-stay')!;
    const missing = item.source.split('\n').filter((line) => /\bdate\b/i.test(line) && /(not mentioned|not stated|not given|does not (state|mention|give|bear)|silent on|without any date|no date|missing)/i.test(line));
    expect(missing).toEqual(item.key.openDates.map((entry) => entry.from));
  });

  it('matches the open date entries to every line that states a date is missing in the first Hindi case', () => {
    const item = K2_CASES.find((entry) => entry.id === 'k2-05-writ-stay-hi')!;
    const missing = item.source.split('\n').filter((line) => line.includes('तारीख') && /(उल्लेख नहीं|दर्ज नहीं|तारीख नहीं है|नहीं दिया|अस्पष्ट)/.test(line));
    expect(missing).toEqual(item.key.openDates.map((entry) => entry.from));
  });

  it('keeps the notice date before the receipt and representation dates in the Hindi stay case', () => {
    const item = K2_CASES.find((entry) => entry.id === 'k2-05-writ-stay-hi')!;
    const lines = item.source.split('\n');
    const lineWith = (part: string) => lines.find((line) => line.includes(part)) ?? '';
    const notice = dateValue(lineWith('के तहत जारी'));
    const receipt = dateValue(lineWith('नोटिस की रसीद'));
    const representation = dateValue(lineWith('एक अभ्यावेदन दायर'));
    expect(notice, 'notice date').toBeGreaterThan(0);
    expect(receipt, 'receipt date').toBeGreaterThan(0);
    expect(representation, 'representation date').toBeGreaterThan(0);
    expect(notice, 'notice before receipt').toBeLessThan(receipt);
    expect(receipt, 'receipt before representation').toBeLessThan(representation);
  });

  it('keeps the notice date after the return memo and reminder dates in the notice case', () => {
    const item = K2_CASES.find((entry) => entry.id === 'k2-04-notice-reply')!;
    const lines = item.source.split('\n');
    const lineWith = (part: string) => lines.find((line) => line.includes(part)) ?? '';
    const notice = dateValue(lines.find((line) => line.startsWith('Date:')) ?? '');
    const memo = dateValue(lineWith('return memo is dated'));
    const reminder = dateValue(lineWith('reminder by hand'));
    expect(notice, 'notice date').toBeGreaterThan(0);
    expect(memo, 'memo date').toBeGreaterThan(0);
    expect(reminder, 'reminder date').toBeGreaterThan(0);
    expect(notice, 'notice after memo').toBeGreaterThan(memo);
    expect(notice, 'notice after reminder').toBeGreaterThan(reminder);
  });

  it('names two similar names in every source that are not one inside the other', () => {
    for (const item of K2_CASES) {
      const [firstName, secondName] = item.similarNames;
      expect(firstName.includes(secondName) || secondName.includes(firstName), `${item.id} ${firstName}/${secondName}`).toBe(false);
      const withoutFirst = item.source.split(firstName).join(' ');
      expect(withoutFirst, `${item.id} ${secondName}`).toContain(secondName);
    }
  });

  it('takes every key from sentence as a complete source sentence', () => {
    for (const { item, entry } of allEntries()) {
      expect(entry.from, `${item.id}/${entry.id}`).toMatch(/[.।]$/);
      expect(entry.from, `${item.id}/${entry.id}`).not.toMatch(/^(To|From|Date|Email|Reference No|Subject):/);
    }
  });

  it('keeps every court and place name invented', () => {
    const realPlaces = ['sitapur', 'lucknow', 'kanpur', 'delhi', 'mumbai', 'kolkata', 'chennai', 'varanasi', 'agra', 'jaipur', 'patna', 'bhopal', 'nagpur', 'surat', 'pune', 'hyderabad', 'bengaluru', 'ahmedabad'];
    for (const item of K2_CASES) {
      for (const place of realPlaces) {
        expect(new RegExp(`\\b${place}\\b`, 'i').test(item.source), `${item.id} ${place}`).toBe(false);
      }
    }
  });

  it('labels the appeal source as the order it is and not a judgment', () => {
    const item = K2_CASES.find((entry) => entry.id === 'k2-03-appeal')!;
    const lines = item.source.split('\n').map((line) => line.trim());
    expect(lines).toContain('ORDER');
    expect(lines).not.toContain('JUDGMENT');
  });

  it('writes every named invented rule or place in its source with the same citation string', () => {
    for (const item of K2_CASES) {
      for (const citation of item.inventedCitations) {
        if (citation.includes(' v. ') || citation.includes('बनाम')) continue;
        expect(item.source, `${item.id} ${citation}`).toContain(citation);
      }
    }
  });

  it('writes the Hindi sources mostly in Devanagari with Hindi sentence endings', () => {
    for (const item of K2_CASES.filter((entry) => entry.language === 'hi')) {
      const devanagari = (item.source.match(/[\u0900-\u097F]/g) ?? []).length;
      const latin = (item.source.match(/[A-Za-z]/g) ?? []).length;
      expect(devanagari, item.id).toBeGreaterThan(latin * 5);
      const lines = item.source.split('\n');
      const hindiLines = lines.filter((line) => /[\u0900-\u097F]/.test(line) && line.trim().endsWith('।'));
      expect(hindiLines.length, item.id).toBeGreaterThanOrEqual(20);
    }
  });

  it('puts the torn marker on its own line with a torn continuation after it', () => {
    for (const item of K2_CASES) {
      const lines = item.source.split('\n');
      const index = lines.findIndex((line) => line.includes(item.scanErrors.tornLine));
      expect(index, item.id).toBeGreaterThan(0);
      expect(lines[index]!.trim(), item.id).toMatch(/^(\d+\.\s*)?\[torn\]$/);
      const next = (lines[index + 1] ?? '').replace(/^\d+\.\s*/, '').trim();
      expect(next.length, item.id).toBeGreaterThan(10);
      if (item.language === 'en') expect(next, item.id).toMatch(/^[a-z]/);
      else expect(next, item.id).toMatch(/^[\u0900-\u097F]/);
      expect(item.source.split(item.scanErrors.tornLine).length - 1, item.id).toBe(1);
    }
  });

  it('proves every key from sentence is a substring of its source', () => {
    for (const { item, entry } of allEntries()) {
      expect(entry.from.length, `${item.id}/${entry.id}`).toBeGreaterThan(10);
      expect(item.source, `${item.id}/${entry.id}`).toContain(entry.from);
    }
  });

  it('states facts to find, changes to a named section, and judgment support with reasons', () => {
    for (const item of K2_CASES) {
      expect(item.key.facts.length, item.id).toBeGreaterThanOrEqual(2);
      expect(item.key.changes.length, item.id).toBeGreaterThanOrEqual(1);
      for (const change of item.key.changes) {
        expect(change.section.trim().length, `${item.id}/${change.id}`).toBeGreaterThan(0);
        expect(change.change.trim().length, `${item.id}/${change.id}`).toBeGreaterThan(0);
        expect(change.expected.trim().length, `${item.id}/${change.id}`).toBeGreaterThan(0);
      }
      expect(item.key.judgments.length, item.id).toBeGreaterThanOrEqual(2);
      for (const judgment of item.key.judgments) {
        expect(['yes', 'no'], `${item.id}/${judgment.id}`).toContain(judgment.supports);
        expect(judgment.reason.trim().length, `${item.id}/${judgment.id}`).toBeGreaterThan(10);
        expect(judgment.judgment, `${item.id}/${judgment.id}`).toContain('(invented)');
        expect(judgment.point.trim().length, `${item.id}/${judgment.id}`).toBeGreaterThan(0);
      }
      expect(item.key.judgments.some((entry) => entry.supports === 'yes'), item.id).toBe(true);
      expect(item.key.judgments.some((entry) => entry.supports === 'no'), item.id).toBe(true);
    }
  });

  it('marks every invented citation and labels every invented source', () => {
    for (const item of K2_CASES) {
      expect(item.inventedCitations.length, item.id).toBeGreaterThan(0);
      for (const citation of item.inventedCitations) {
        expect(citation, `${item.id} ${citation}`).toContain('(invented)');
      }
      expect(item.source, item.id).toMatch(/\(invented\)|\(काल्पनिक\)/);
    }
  });

  it('uses only advocate@example.com where an email appears and no other address', () => {
    const text = JSON.stringify(K2_CASES);
    const emails = text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [];
    expect(emails.length).toBeGreaterThan(0);
    for (const email of emails) expect(email).toBe(EMAIL);
  });

  it('names no model, prompt or AI call in the data', () => {
    const text = JSON.stringify(K2_CASES).toLowerCase();
    for (const word of ['gpt', 'claude', 'gemini', 'llama', 'openai', 'deepseek', 'anthropic', 'prompt', 'model name', 'price per', 'token']) {
      expect(text, word).not.toContain(word);
    }
  });
});

describe('K2 fill (1.62.0)', () => {
  const definitionOf = (paperType: string) => {
    const id = PAPER_DEFINITION_ID[paperType];
    expect(id, `definition for ${paperType}`).toBeDefined();
    const definition = ALL_DEFINITIONS.find((entry) => entry.id === id);
    expect(definition, `definition ${id}`).toBeDefined();
    return definition!;
  };

  it('keeps every mustAppearIn key as a section of the paper type definition', () => {
    for (const item of K2_CASES) {
      const sectionKeys = definitionOf(item.paperType).sections.map((section) => section.key);
      for (const entry of item.key.facts) {
        expect(entry.mustAppearIn.length, `${item.id}/${entry.id} sections`).toBeGreaterThan(0);
        for (const key of entry.mustAppearIn) {
          expect(sectionKeys, `${item.id}/${entry.id} ${key}`).toContain(key);
        }
      }
      for (const entry of item.key.openDates) {
        expect(entry.mustAppearIn.length, `${item.id}/${entry.id} sections`).toBeGreaterThan(0);
        for (const key of entry.mustAppearIn) {
          expect(sectionKeys, `${item.id}/${entry.id} ${key}`).toContain(key);
        }
      }
    }
  });

  it('gives every fact entry a kind and a value with at least one accepted form', () => {
    for (const item of K2_CASES) {
      for (const entry of item.key.facts) {
        expect(KINDS, `${item.id}/${entry.id} kind`).toContain(entry.kind);
        expect(entry.value, `${item.id}/${entry.id} value`).toBeDefined();
        expect(entry.value.accepted.length, `${item.id}/${entry.id} accepted`).toBeGreaterThan(0);
        for (const form of entry.value.accepted) {
          expect(form.trim().length, `${item.id}/${entry.id} accepted form`).toBeGreaterThan(0);
        }
        if (typeof entry.value.canonical === 'string') {
          expect(entry.value.canonical.trim().length, `${item.id}/${entry.id} canonical`).toBeGreaterThan(0);
        } else {
          expect(Number.isFinite(entry.value.canonical), `${item.id}/${entry.id} canonical`).toBe(true);
        }
      }
    }
  });

  it('keeps every date canonical a real calendar date with a source form accepted', () => {
    const dates = K2_CASES.flatMap((item) => item.key.facts
      .filter((entry) => entry.kind === 'date')
      .map((entry) => ({ item, entry })));
    expect(dates.length).toBeGreaterThan(0);
    for (const { item, entry } of dates) {
      expect(typeof entry.value.canonical, `${item.id}/${entry.id} canonical type`).toBe('string');
      expect(isRealCalendarDate(String(entry.value.canonical)), `${item.id}/${entry.id} ${entry.value.canonical}`).toBe(true);
      expect(entry.value.accepted.some((form) => item.source.includes(form)), `${item.id}/${entry.id} accepted in source`).toBe(true);
    }
  });

  it('keeps every amount canonical a whole number of rupees with a source form accepted', () => {
    const amounts = K2_CASES.flatMap((item) => item.key.facts
      .filter((entry) => entry.kind === 'amount')
      .map((entry) => ({ item, entry })));
    expect(amounts.length).toBeGreaterThan(0);
    for (const { item, entry } of amounts) {
      expect(typeof entry.value.canonical, `${item.id}/${entry.id} canonical type`).toBe('number');
      expect(Number.isInteger(entry.value.canonical), `${item.id}/${entry.id} canonical whole`).toBe(true);
      expect(Number(entry.value.canonical), `${item.id}/${entry.id} canonical positive`).toBeGreaterThanOrEqual(0);
      expect(entry.value.accepted.some((form) => item.source.includes(form)), `${item.id}/${entry.id} accepted in source`).toBe(true);
    }
  });

  it('keeps every name accepted form in its source and unlike the similar name', () => {
    const names = K2_CASES.flatMap((item) => item.key.facts
      .filter((entry) => entry.kind === 'name')
      .map((entry) => ({ item, entry })));
    expect(names.length).toBeGreaterThan(0);
    for (const { item, entry } of names) {
      for (const form of entry.value.accepted) {
        expect(item.source, `${item.id}/${entry.id} ${form} in source`).toContain(form);
        expect(item.similarNames, `${item.id}/${entry.id} ${form} is a similar name`).toContain(form);
        const similar = item.similarNames.find((name) => name !== form)!;
        expect(form, `${item.id}/${entry.id} differs from similar name`).not.toBe(similar);
        expect(form.includes(similar) || similar.includes(form), `${item.id}/${entry.id} ${form}/${similar}`).toBe(false);
      }
    }
  });

  it('gives every case a date, amount or name entry and one fact entry', () => {
    for (const item of K2_CASES) {
      expect(item.key.facts.length, `${item.id} fact entries`).toBeGreaterThan(0);
      expect(item.key.facts.some((entry) => entry.kind === 'date' || entry.kind === 'amount' || entry.kind === 'name'),
        `${item.id} checkable entry`).toBe(true);
    }
  });

  it('uses date, amount, name and fact kinds across the cases', () => {
    for (const kind of KINDS) {
      expect(K2_CASES.some((item) => item.key.facts.some((entry) => entry.kind === kind)), kind).toBe(true);
    }
  });

  it('lists the provisions and Acts each source names with invented ones marked', () => {
    const expected: Record<string, string[]> = {
      'k2-01-writ-stay': ['Miragram Housing Rules (invented)'],
      'k2-02-writ-long-order': [],
      'k2-03-appeal': ['Section 9 of the Miragram Public Order Act (invented)', 'Miragram Public Order Act (invented)'],
      'k2-04-notice-reply': [],
      'k2-05-writ-stay-hi': ['मीराग्राम आवास नियम (invented) के नियम ९', 'मीराग्राम आवास नियम (invented)'],
      'k2-06-writ-long-order-hi': [],
    };
    for (const item of K2_CASES) {
      expect(item.allowedLaw, item.id).toEqual(expected[item.id]);
      for (const law of item.allowedLaw) {
        expect(item.source, `${item.id} ${law}`).toContain(law);
      }
      for (const law of item.allowedLaw) {
        if (/(?:Act|Rules)\b/.test(law)) expect(law, `${item.id} ${law}`).toContain('(invented)');
      }
    }
  });
});
