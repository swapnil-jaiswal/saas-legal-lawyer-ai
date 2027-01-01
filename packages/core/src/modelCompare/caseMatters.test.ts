// K2 fill B (1.62.0): every case carries the app's own paper id, an invented new draft and the section
// paragraphs before each change. The matters are made with the app's own new-draft setup and matter operations.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALL_DEFINITIONS } from '../doctypes';
import { repairDraft } from '../draftRepair';
import type { DraftRecord } from '../types';
import { parseMatterBody } from '../matterOps';
import { NEW_PAPER_LAYOUT } from '../paperLayout';
import { isIsoDate } from '../drafts';
import { statedDates, statedSums } from '../grounding';
import { K2_CASES } from './cases';
import type { K2Case } from './keyTypes';

const cases = K2_CASES as unknown as K2Case[];
const PAPER_DEFINITION_ID: Record<string, string> = {
  writ_stay: 'petition',
  writ_long_order: 'petition',
  appeal: 'first_appeal',
  notice_reply: 'replication',
  writ_stay_hi: 'petition',
  writ_long_order_hi: 'petition',
};

const isoOfDate = (date: { day: number | null; month: number; year: number | null }): string | null =>
  date.day === null || date.year === null
    ? null
    : `${String(date.year).padStart(4, '0')}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`;

const datesInText = (text: string): string[] =>
  statedDates(text).flatMap((entry) => {
    if (entry.date === null) return [];
    const iso = isoOfDate(entry.date);
    return iso === null || !isIsoDate(iso) ? [] : [iso];
  });

const sumsInText = (text: string): number[] => statedSums(text).map((entry) => entry.value);

// The subject words of an open-date label: the words that say what date is missing.
const OPEN_DATE_STOP = new Set([
  'date', 'on', 'which', 'the', 'of', 'was', 'is', 'in', 'to', 'a', 'an', 'and',
  'की', 'का', 'के', 'पर', 'को', 'से', 'में', 'कि', 'है', 'हैं', 'तारीख', 'दिनांक',
]);
const openSubjectWords = (label: string): string[] =>
  label.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word !== '' && !OPEN_DATE_STOP.has(word));

const matterTexts = (item: K2Case): string[] => {
  const matter = item.matter;
  const texts: string[] = [];
  for (const fact of matter.facts) texts.push(fact.text);
  for (const entry of matter.chronology) texts.push(entry.event, entry.dateText);
  for (const entry of matter.docAnswers === undefined ? [] : Object.entries(matter.docAnswers)) {
    texts.push(entry[0], typeof entry[1] === 'string' ? entry[1] : String(entry[1]));
  }
  for (const entry of Object.entries(matter.dateValues ?? {})) texts.push(entry[0], entry[1]);
  for (const entry of Object.entries(matter.fieldValues ?? {})) texts.push(entry[0], entry[1]);
  for (const entry of Object.entries(matter.caseDetails ?? {})) {
    if (typeof entry[1] === 'string') texts.push(entry[1]);
  }
  for (const answer of matter.interview) texts.push(answer.answer);
  for (const authority of matter.authorities) texts.push(authority.authority.title, authority.authority.citation);
  if (matter.impugnedOrder !== null) {
    texts.push(matter.impugnedOrder.text, matter.impugnedOrder.authority, matter.impugnedOrder.reference);
  }
  return texts.filter((text) => text.trim() !== '');
};

const CHANGE_STOP = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'any', 'not', 'are', 'was', 'were', 'has', 'have', 'had',
  'from', 'into', 'onto', 'its', 'his', 'her', 'their', 'said', 'for',
  'की', 'का', 'के', 'पर', 'को', 'से', 'में', 'कि', 'है', 'हैं', 'और', 'एक', 'कोई', 'तक',
]);
const changeStems = (text: string): string[] => {
  const words = text.toLowerCase().split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 3 && !CHANGE_STOP.has(word));
  const stems = words.map((word) => (/[\u0900-\u097F]/.test(word) ? word.slice(0, 2) : word.slice(0, 3)));
  return [...new Set(stems)];
};

describe('K2 fill B (1.62.0)', () => {
  it('gives every case the app paper id of its type', () => {
    for (const item of cases) {
      const expected = PAPER_DEFINITION_ID[item.paperType];
      expect(expected, `${item.id} definition`).toBeDefined();
      expect(item.docTypeId, item.id).toBe(expected);
      const definition = ALL_DEFINITIONS.find((entry) => entry.id === item.docTypeId);
      expect(definition, `${item.id} definition exists`).toBeDefined();
    }
  });

  it('parses every matter back unchanged and keeps it a new draft in the case language', () => {
    for (const item of cases) {
      const matter = item.matter;
      expect(matter, `${item.id} matter`).toBeDefined();
      const parsed = parseMatterBody(matter);
      expect(parsed.ok, `${item.id} parses`).toBe(true);
      if (!parsed.ok) continue;
      expect(JSON.parse(JSON.stringify(parsed.matter)), `${item.id} round trip`).toEqual(JSON.parse(JSON.stringify(matter)));
      expect(matter.paperLayout, item.id).toBe(NEW_PAPER_LAYOUT);
      expect(matter.draftLanguage, item.id).toBe(item.language);
    }
  });

  it('answers every question of the case paper type', () => {
    for (const item of cases) {
      const definition = ALL_DEFINITIONS.find((entry) => entry.id === item.docTypeId);
      expect(definition, item.id).toBeDefined();
      for (const question of definition!.questions) {
        const answer = item.matter.docAnswers?.[question.key];
        if (typeof answer === 'boolean') continue;
        expect(typeof answer, `${item.id} ${question.key}`).toBe('string');
        expect((answer as string).trim().length, `${item.id} ${question.key}`).toBeGreaterThan(0);
      }
    }
  });

  it('gives every fact a source and keeps the dates and sources of the facts', () => {
    const sources = ['bare_facts', 'impugned_order', 'interview', 'answer', 'advocate'];
    for (const item of cases) {
      expect(item.matter.facts.length, item.id).toBeGreaterThan(0);
      for (const fact of item.matter.facts) {
        expect(sources, `${item.id} ${fact.id}`).toContain(fact.source);
        expect(fact.status, `${item.id} ${fact.id}`).toBe('confirmed');
      }
      expect(item.matter.chronology.length, `${item.id} dates`).toBeGreaterThan(0);
      for (const entry of item.matter.chronology) {
        expect(entry.date === null ? null : isIsoDate(entry.date), `${item.id} ${entry.id} date`).toBe(true);
        expect(datesInText(entry.dateText), `${item.id} ${entry.id} date text`).toContain(entry.date);
      }
    }
  });

  it('holds every matter fact in the case source or by its date, amount or name value', () => {
    for (const item of cases) {
      const sourceDates = new Set(datesInText(item.source));
      const sourceSums = new Set(sumsInText(item.source));
      const keyNames = item.key.facts.filter((entry) => entry.kind === 'name').flatMap((entry) => entry.value.accepted);
      const openStatements = item.key.openDates.map((open) => open.from.split(item.scanErrors.brokenWord).join('').trim());
      for (const fact of item.matter.facts) {
        const inSource = item.source.includes(fact.text)
          || openStatements.some((statement) => fact.text.includes(statement) || statement.includes(fact.text));
        const datesStand = datesInText(fact.text).every((date) => sourceDates.has(date));
        const sumsStand = sumsInText(fact.text).every((sum) => sourceSums.has(sum));
        const mentionedNames = item.similarNames.filter((name) => fact.text.includes(name));
        const namesStand = mentionedNames.every((name) => keyNames.includes(name))
          || keyNames.some((name) => fact.text.includes(name));
        const keyValues = item.key.facts.flatMap((entry) => entry.kind === 'name'
          ? entry.value.accepted
          : [...entry.value.accepted, ...(datesInText(entry.expected).length > 0 || sumsInText(entry.expected).length > 0 ? [] : [entry.expected])]);
        const carriesValue = keyValues.some((value) => fact.text.includes(value))
          || datesInText(fact.text).length > 0 || sumsInText(fact.text).length > 0;
        expect(inSource || (datesStand && sumsStand && namesStand && carriesValue),
          `${item.id} ${fact.id} ${fact.text}`).toBe(true);
      }
    }
  });

  it('agrees every key fact entry with a matter fact by canonical value', () => {
    for (const item of cases) {
      const factDates = new Set(item.matter.facts.flatMap((fact) => datesInText(fact.text)));
      const factSums = new Set(item.matter.facts.flatMap((fact) => sumsInText(fact.text)));
      for (const entry of item.key.facts) {
        if (entry.kind === 'date') {
          expect(factDates, `${item.id}/${entry.id} date`).toContain(entry.value.canonical);
        } else if (entry.kind === 'amount') {
          expect(factSums, `${item.id}/${entry.id} amount`).toContain(Number(entry.value.canonical) * 100);
        } else if (entry.kind === 'name') {
          expect(item.matter.facts.some((fact) => entry.value.accepted.some((form) => fact.text.includes(form))),
            `${item.id}/${entry.id} name`).toBe(true);
        } else {
          expect(item.matter.facts.some((fact) => fact.text.includes(entry.expected)),
            `${item.id}/${entry.id} fact`).toBe(true);
        }
      }
    }
  });

  it('keeps every open date empty in the matter and writes no date for it', () => {
    for (const item of cases) {
      for (const open of item.key.openDates) {
        const subjects = openSubjectWords(open.label);
        expect(subjects.length, `${item.id}/${open.id} label`).toBeGreaterThan(0);
        for (const text of matterTexts(item)) {
          const folded = text.toLowerCase();
          if (!subjects.every((word) => folded.includes(word))) continue;
          expect(datesInText(text), `${item.id}/${open.id} ${text}`).toEqual([]);
        }
        const cleanedFrom = open.from.split(item.scanErrors.brokenWord).join('').trim();
        const openFacts = item.matter.facts.filter((fact) => fact.text.includes(cleanedFrom));
        expect(openFacts.length, `${item.id}/${open.id} fact`).toBeGreaterThan(0);
        for (const fact of openFacts) expect(datesInText(fact.text), `${item.id}/${open.id} ${fact.id}`).toEqual([]);
        for (const entry of item.matter.chronology) {
          const folded = `${entry.event} ${entry.dateText}`.toLowerCase();
          if (!subjects.every((word) => folded.includes(word))) continue;
          expect(entry.date, `${item.id}/${open.id} ${entry.id}`).toBeNull();
        }
      }
    }
  });

  it('makes every key name entry a party of the matter', () => {
    for (const item of cases) {
      const partyNames = new Set(item.matter.parties.map((party) => party.name));
      const names = item.key.facts.filter((entry) => entry.kind === 'name');
      expect(names.length, item.id).toBeGreaterThan(0);
      for (const entry of names) {
        expect(partyNames, `${item.id}/${entry.id} ${entry.expected}`).toContain(entry.expected);
      }
    }
  });

  it('writes every Hindi matter fact mostly in Devanagari', () => {
    for (const item of cases.filter((entry) => entry.language === 'hi')) {
      for (const fact of item.matter.facts) {
        const devanagari = (fact.text.match(/[\u0900-\u097F]/g) ?? []).length;
        const latin = (fact.text.match(/[A-Za-z]/g) ?? []).length;
        expect(devanagari, `${item.id} ${fact.id}`).toBeGreaterThan(latin * 3);
      }
    }
  });

  it('keeps every section without text in the matter', () => {
    for (const item of cases) {
      expect(Object.keys(item.matter.sections), item.id).toEqual([]);
    }
  });

  it('carries every key judgment on the matter authorities', () => {
    for (const item of cases) {
      const held = new Set(item.matter.authorities.flatMap((entry) => [entry.authority.title, entry.authority.citation]));
      for (const judgment of item.key.judgments) {
        expect(held, `${item.id}/${judgment.id}`).toContain(judgment.judgment);
      }
    }
  });

  it('gives every change non-empty current text that holds what it alters and not the result', () => {
    const FORBIDDEN_BEFORE: Record<string, string[]> = {
      'k2-01-writ-stay/c2': ['asks for a stay', 'stay of the demolition notice'],
      'k2-02-writ-long-order/c2': ['no date is given', 'without any date'],
      'k2-03-appeal/c2': ['conviction rests on the store manager alone', 'store manager alone'],
      'k2-04-notice-reply/c1': ['will deny', 'dishonour date is given', 'silent on the date of the alleged dishonour'],
      'k2-05-writ-stay-hi/c2': ['रोक चाहता', 'रोक मांगता'],
      'k2-06-writ-long-order-hi/c2': ['तारीख न होने का उल्लेख करें', 'तारीख का उल्लेख नहीं', 'अभी स्पष्ट नहीं'],
    };
    const bare = (text: string): string => text.toLowerCase().replace(/[.।]\s*$/u, '').trim();
    for (const item of cases) {
      for (const change of item.key.changes) {
        const id = `${item.id}/${change.id}`;
        expect(Array.isArray(change.currentText), id).toBe(true);
        expect(change.currentText.length, id).toBeGreaterThan(0);
        for (const paragraph of change.currentText) {
          expect(paragraph.trim().length, id).toBeGreaterThan(0);
        }
        const before = change.currentText.join(' ');
        const folded = before.toLowerCase();
        expect(folded.includes(bare(change.expected)), `${id} not the result`).toBe(false);
        expect(folded.includes(bare(change.change)), `${id} not the instruction`).toBe(false);
        for (const phrase of FORBIDDEN_BEFORE[id] ?? []) {
          expect(folded, `${id} forbidden ${phrase}`).not.toContain(phrase.toLowerCase());
        }
        for (const stem of changeStems(change.change)) {
          expect(folded, `${id} ${stem}`).toContain(stem);
        }
      }
    }
  });

  it('does not carry a scan error broken word into a matter fact', () => {
    for (const item of cases) {
      for (const fact of item.matter.facts) {
        expect(fact.text, `${item.id} ${fact.id}`).not.toContain(item.scanErrors.brokenWord);
      }
    }
  });

  it('records on every fact the source it comes from', () => {
    for (const item of cases) {
      const sources = new Set(item.matter.facts.map((fact) => fact.source));
      expect(item.matter.facts.every((fact) => fact.source !== undefined), item.id).toBe(true);
      expect(sources.size, `${item.id} sources`).toBeGreaterThan(1);
      expect(sources.has('impugned_order'), `${item.id} impugned order source`).toBe(true);
    }
  });

  it('builds the new draft one app step at a time, each step read back by parseMatterBody', () => {
    const source = readFileSync(join(__dirname, 'caseMatters.ts'), 'utf8');
    expect((source.match(/parseMatterBody\(/g) ?? []).length).toBeGreaterThanOrEqual(6);
    expect(source).not.toContain('const body: MatterBodyV1 = { ...matter, parties, facts, chronology, authorities }');
  });

  it('survives repairDraft and a save, reload and save again without a conflict copy', () => {
    const at = '2027-01-01T09:00:00.000Z';
    for (const item of cases) {
      const record = {
        schemaVersion: 1,
        meta: {
          id: 'd1', title: 'Invented draft', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
          orderNote: '', paperSize: 'A4', docType: item.docTypeId, createdAt: at, updatedAt: at,
          versions: { dev: 1 }, revision: 1, deleted: false,
        },
        body: JSON.parse(JSON.stringify(item.matter)),
      } as unknown as DraftRecord;
      const reloaded = repairDraft(JSON.parse(JSON.stringify(record)) as DraftRecord);
      expect(JSON.parse(JSON.stringify(reloaded.body)), `${item.id} kept`).toEqual(JSON.parse(JSON.stringify(item.matter)));
      const parsed = parseMatterBody(JSON.parse(JSON.stringify(reloaded.body)) as Record<string, unknown>);
      expect(parsed.ok, `${item.id} reload parses`).toBe(true);
      if (!parsed.ok) continue;
      expect(JSON.parse(JSON.stringify(parsed.matter)), `${item.id} reload equal`).toEqual(JSON.parse(JSON.stringify(item.matter)));
      const again = repairDraft(JSON.parse(JSON.stringify(reloaded)) as DraftRecord);
      expect(JSON.parse(JSON.stringify(again.body)), `${item.id} second save`).toEqual(JSON.parse(JSON.stringify(reloaded.body)));
      expect((again.meta as unknown as Record<string, unknown>).conflictOf, `${item.id} conflict`).toBeUndefined();
    }
  });
});
