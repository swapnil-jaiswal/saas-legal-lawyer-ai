// The pure rows of the admin page's AI models card: plain words per function, grouping by family, version and
// level, family and warning rules, sums, costs and calls. All names and numbers are invented.
import { describe, expect, it } from 'vitest';
import type { AdminModelsResponse, AdminModelsRow } from '@arzi/core/limits';
import {
  answerSameVersion, costText, familyOf, functionLabel, modelsRowsOf, otherModelsOf, sourceLineOf,
} from './modelsRows';

const row = (over: Partial<AdminModelsRow> = {}): AdminModelsRow => ({
  fn: 'extract', task: 'extract', model: 'model-b', level: 'low', calls: 2, microUsd: 300,
  answeredModel: null, ...over,
});
const answer = (rows: AdminModelsRow[], otherModels: AdminModelsResponse['otherModels'] = []): AdminModelsResponse =>
  ({ month: '2030-01', source: 'settings_file', rows, otherModels });

// The example answer of the relay notes (invented).
const EXAMPLE: AdminModelsResponse = {
  month: '2030-01',
  source: 'settings_file',
  rows: [
    { fn: 'extract', task: 'extract', model: 'model-b', level: 'low', calls: 2, microUsd: 300,
      answeredModel: 'model-answered-a' },
    { fn: 'reading.summary', task: 'reading_summary', model: 'model-t', level: 'medium', calls: null, microUsd: null,
      answeredModel: null },
    { fn: 'section.grounds', task: 'draft_section', model: 'model-a', level: 'high', calls: 3, microUsd: 90,
      answeredModel: null },
  ],
  otherModels: [
    { fn: 'extract', model: 'model-old', calls: 1, microUsd: 50, answeredModel: null },
    { fn: 'ghost.fn', model: 'model-a', calls: 4, microUsd: 70, answeredModel: 'model-answered-b' },
  ],
};

describe('sourceLineOf', () => {
  it('gives the panel words, the red damaged line, and the settings-file words for any other source', () => {
    expect(sourceLineOf('panel')).toEqual({ text: 'These settings come from this panel.', damaged: false });
    expect(sourceLineOf('damaged')).toEqual({
      text: "The saved settings can't be read. Arzi uses the server's settings file.", damaged: true,
    });
    expect(sourceLineOf('settings_file')).toEqual({
      text: "These settings come from the server's settings file.", damaged: false,
    });
    expect(sourceLineOf('from_a_newer_server')).toEqual({
      text: "These settings come from the server's settings file.", damaged: false,
    });
  });
});

describe('functionLabel', () => {
  it('gives the plain words of every known function and its own name for an unknown one', () => {
    expect(functionLabel('extract')).toBe('Find facts in papers');
    expect(functionLabel('section.grounds')).toBe('Draft sections and other papers');
    expect(functionLabel('doc.anything')).toBe('Draft sections and other papers');
    expect(functionLabel('reading.summary')).toBe('Read a document');
    expect(functionLabel('reading.review')).toBe('Read a document');
    expect(functionLabel('revise')).toBe('Change a section');
    expect(functionLabel('revise.changes')).toBe('Change a section');
    expect(functionLabel('support_check')).toBe('Check a judgment supports the point');
    expect(functionLabel('ghost.fn')).toBe('ghost.fn');
    expect(functionLabel('section.')).toBe('section.');
  });
});

describe('familyOf', () => {
  it('keeps the letter words, drops the first when more than one, and capitalises the first letter', () => {
    expect(familyOf('model-a')).toBe('A');
    expect(familyOf('model-b')).toBe('B');
    expect(familyOf('model-old')).toBe('Old');
    expect(familyOf('x-1')).toBe('X');
    expect(familyOf('x-1-20300101')).toBe('X');
    expect(familyOf('x-1-beta')).toBe('Beta');
    expect(familyOf('vendor-3-5-river')).toBe('River');
    expect(familyOf('model-answered-a')).toBe('Answered a');
  });

  it('is a dash when no word is made only of letters', () => {
    expect(familyOf('1-2')).toBe('-');
    expect(familyOf('')).toBe('-');
  });
});

describe('answerSameVersion', () => {
  it('treats the version and the version with a dash and 8 digits as the same', () => {
    expect(answerSameVersion('x-1', 'x-1')).toBe(true);
    expect(answerSameVersion('x-1', 'x-1-20300101')).toBe(true);
  });

  it('treats any other answered name as different', () => {
    expect(answerSameVersion('x-1', 'x-10')).toBe(false);
    expect(answerSameVersion('x-1', 'x-1-beta')).toBe(false);
    expect(answerSameVersion('x-1', 'x-1-2030010')).toBe(false);
    expect(answerSameVersion('x-1', 'x-1-203001011')).toBe(false);
    expect(answerSameVersion('x-1', 'x-2-20300101')).toBe(false);
  });
});

describe('costText', () => {
  it('writes money as the spend table writes it and null as not counted yet', () => {
    expect(costText(null)).toBe('Not counted yet');
    expect(costText(0)).toBe('$0.00');
    expect(costText(300)).toBe('Under $0.01');
    expect(costText(1_234_567)).toBe('$1.23');
    expect(costText(10_000_000)).toBe('$10.00');
  });
});

describe('modelsRowsOf', () => {
  it('builds the example answer: three rows in group order, the first with its answered name', () => {
    const rows = modelsRowsOf(EXAMPLE);
    expect(rows.map((r) => [r.label, r.family, r.version, r.level, r.cost, r.calls, r.parts])).toEqual([
      ['Find facts in papers', 'B', 'model-b', 'low', 'Under $0.01', '2', null],
      ['Draft sections and other papers', 'A', 'model-a', 'high', 'Under $0.01', '3', null],
      ['Read a document', 'T', 'model-t', 'medium', 'Not counted yet', 'Not counted yet', null],
    ]);
    expect(rows[0]?.warnings).toEqual(['model-answered-a']);
    expect(rows[1]?.warnings).toEqual([]);
    expect(rows[2]?.warnings).toEqual([]);
  });

  it('shows every row as not counted yet when no counts came', () => {
    const rows = modelsRowsOf(answer([
      row({ fn: 'extract', calls: null, microUsd: null }),
      row({ fn: 'section.grounds', calls: null, microUsd: null }),
    ]));
    expect(rows.map((r) => [r.cost, r.calls])).toEqual([
      ['Not counted yet', 'Not counted yet'],
      ['Not counted yet', 'Not counted yet'],
    ]);
  });

  it('shows calls 0 as 0 and money 0 as $0.00', () => {
    const rows = modelsRowsOf(answer([row({ calls: 0, microUsd: 0 })]));
    expect(rows[0]?.calls).toBe('0');
    expect(rows[0]?.cost).toBe('$0.00');
  });

  it('makes one row of a group whose members share family, version and level, with the number of parts', () => {
    const fns = Array.from({ length: 12 }, (_, i) => `section.p${String(i + 1)}`);
    const rows = modelsRowsOf(answer(fns.map((fn) => row({ fn, calls: 1, microUsd: 1_000_000 }))));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.label).toBe('Draft sections and other papers');
    expect(rows[0]?.parts).toBe('12 parts');
    expect(rows[0]?.calls).toBe('12');
    expect(rows[0]?.cost).toBe('$12.00');
  });

  it('groups section.* and doc.* together, reading.* together and revise with revise.changes', () => {
    const rows = modelsRowsOf(answer([
      row({ fn: 'doc.grounds' }), row({ fn: 'section.grounds' }),
      row({ fn: 'reading.summary' }), row({ fn: 'reading.review' }),
      row({ fn: 'revise' }), row({ fn: 'revise.changes' }),
      row({ fn: 'support_check' }),
    ]));
    expect(rows.map((r) => [r.label, r.parts])).toEqual([
      ['Draft sections and other papers', '2 parts'],
      ['Read a document', '2 parts'],
      ['Change a section', '2 parts'],
      ['Check a judgment supports the point', null],
    ]);
  });

  it('makes two rows for a group when one member has another model', () => {
    const rows = modelsRowsOf(answer([
      row({ fn: 'section.one', model: 'model-a', level: 'high' }),
      row({ fn: 'section.two', model: 'model-b', level: 'low' }),
    ]));
    expect(rows.map((r) => [r.version, r.level, r.parts])).toEqual([
      ['model-a', 'high', '1 part'],
      ['model-b', 'low', '1 part'],
    ]);
  });

  it('adds calls and money of a group, null only when every member is null', () => {
    const rows = modelsRowsOf(answer([
      row({ fn: 'section.one', calls: null, microUsd: null }),
      row({ fn: 'section.two', calls: 3, microUsd: 2_000_000 }),
      row({ fn: 'section.three', calls: 0, microUsd: 500_000 }),
    ]));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.calls).toBe('3');
    expect(rows[0]?.cost).toBe('$2.50');
  });

  it('shows level null as Standard and model null as Could not be read with family -', () => {
    const rows = modelsRowsOf(answer([row({ fn: 'reading.review', model: null, level: null, calls: null, microUsd: null })]));
    expect(rows[0]?.version).toBe('Could not be read');
    expect(rows[0]?.family).toBe('-');
    expect(rows[0]?.level).toBe('Standard');
    expect(rows[0]?.cost).toBe('Not counted yet');
    expect(rows[0]?.calls).toBe('Not counted yet');
  });

  it('shows an unknown function by its own name, sorted after the known groups', () => {
    const rows = modelsRowsOf(answer([row({ fn: 'ghost.fn' }), row({ fn: 'extract' }), row({ fn: 'alpha.fn' })]));
    expect(rows.map((r) => r.label)).toEqual(['Find facts in papers', 'alpha.fn', 'ghost.fn']);
  });

  it('warns only when the answered name differs from the version', () => {
    const rows = modelsRowsOf(answer([
      row({ fn: 'extract', model: 'x-1', answeredModel: 'x-1-20300101' }),
      row({ fn: 'support_check', model: 'x-1', answeredModel: 'x-1-beta' }),
      row({ fn: 'revise', model: 'x-1', answeredModel: 'x-1' }),
    ]));
    expect(rows.map((r) => [r.label, r.warnings])).toEqual([
      ['Find facts in papers', []],
      ['Change a section', []],
      ['Check a judgment supports the point', ['x-1-beta']],
    ]);
  });

  it('drops a repeated answered name within a group and keeps each different one', () => {
    const rows = modelsRowsOf(answer([
      row({ fn: 'section.one', answeredModel: 'model-answered-z' }),
      row({ fn: 'section.two', answeredModel: 'model-answered-z' }),
    ]));
    expect(rows[0]?.warnings).toEqual(['model-answered-z']);
  });
});

describe('otherModelsOf', () => {
  it('lists the other models in plain words with cost and calls', () => {
    expect(otherModelsOf(EXAMPLE).map((r) => [r.label, r.version, r.cost, r.calls])).toEqual([
      ['Find facts in papers', 'model-old', 'Under $0.01', '1'],
      ['ghost.fn', 'model-a', 'Under $0.01', '4'],
    ]);
    expect(otherModelsOf(answer([]))).toEqual([]);
  });
});

describe('a cost under one cent', () => {
  it.each([[0, '$0.00'], [1, 'Under $0.01'], [4_999, 'Under $0.01'], [5_000, '$0.01'], [1_230_000, '$1.23'],
    [null, 'Not counted yet']] as const)('%s micro-dollars reads %s', (amount, text) => {
    expect(costText(amount)).toBe(text);
  });
});
