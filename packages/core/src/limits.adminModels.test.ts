// The screen-side parser of POST /v1/admin/models answers (piece M1, screen half): exact types, unknown keys
// ignored, anything damaged is null and never a throw. All values are invented.
import { describe, expect, it } from 'vitest';
import { parseAdminModelsResponse } from './limits';

const ROW = {
  fn: 'extract', task: 'extract', model: 'model-b', level: 'low', calls: 2, microUsd: 300,
  answeredModel: 'model-answered-a',
};
const OTHER = { fn: 'ghost.fn', model: 'model-a', calls: 4, microUsd: 70, answeredModel: 'model-answered-b' };
const ANSWER = { month: '2030-01', source: 'settings_file', rows: [ROW], otherModels: [OTHER] };
const withRow = (over: Record<string, unknown>): unknown => ({
  ...ANSWER, rows: [{ ...ROW, ...over }],
});
const withOther = (over: Record<string, unknown>): unknown => ({
  ...ANSWER, otherModels: [{ ...OTHER, ...over }],
});
const without = (key: string): unknown => {
  const copy: Record<string, unknown> = { ...ANSWER };
  delete copy[key];
  return copy;
};

describe('parseAdminModelsResponse', () => {
  it('accepts the example answer and returns only the known fields', () => {
    expect(parseAdminModelsResponse(ANSWER)).toEqual(ANSWER);
  });

  it('ignores unknown extra keys at the top and on each row', () => {
    const extra = {
      ...ANSWER, extra: 1, unreadable: ['advocate@example.com'],
      rows: [{ ...ROW, extra: 1 }], otherModels: [{ ...OTHER, extra: 1 }],
    };
    expect(parseAdminModelsResponse(extra)).toEqual(ANSWER);
  });

  it('accepts null model, level, counts and answered name where the type allows them', () => {
    const nulls = {
      month: '2030-01', source: 'settings_file',
      rows: [{ fn: 'reading.summary', task: 'reading_summary', model: null, level: null, calls: null, microUsd: null,
        answeredModel: null }],
      otherModels: [{ fn: 'extract', model: 'model-old', calls: 0, microUsd: 0, answeredModel: null }],
    };
    expect(parseAdminModelsResponse(nulls)).toEqual(nulls);
    expect(parseAdminModelsResponse({ ...ANSWER, rows: [], otherModels: [] }))
      .toEqual({ ...ANSWER, rows: [], otherModels: [] });
  });

  it('accepts an unknown source and keeps it readable', () => {
    expect(parseAdminModelsResponse({ ...ANSWER, source: 'panel' }))
      .toEqual({ ...ANSWER, source: 'panel' });
    expect(parseAdminModelsResponse({ ...ANSWER, source: 'from_a_newer_server' }))
      .toEqual({ ...ANSWER, source: 'from_a_newer_server' });
  });

  it('refuses a damaged answer: a wrong shape at the top', () => {
    for (const bad of [
      null, undefined, 1, 'x', true, [], {}, { ...ANSWER, source: null }, { ...ANSWER, source: '' },
      { ...ANSWER, month: 203001 }, { ...ANSWER, month: '' }, without('month'), without('source'),
      { ...ANSWER, rows: 'x' }, { ...ANSWER, rows: null }, { ...ANSWER, rows: {} }, without('rows'),
      { ...ANSWER, otherModels: 'x' }, { ...ANSWER, otherModels: null }, without('otherModels'),
    ]) {
      expect(parseAdminModelsResponse(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it('refuses a sparse rows or otherModels array', () => {
    const holey = (n: number): unknown[] => {
      const out: unknown[] = [];
      out[n] = ROW;
      return out;
    };
    expect(parseAdminModelsResponse({ ...ANSWER, rows: holey(2) })).toBeNull();
    const holeyOther = holey(2);
    holeyOther[2] = OTHER;
    expect(parseAdminModelsResponse({ ...ANSWER, otherModels: holeyOther })).toBeNull();
  });

  it('refuses a damaged row: missing or wrongly typed fields', () => {
    for (const bad of [
      { ...ANSWER, rows: [null] }, { ...ANSWER, rows: ['x'] }, { ...ANSWER, rows: [{}] },
      withRow({ fn: '' }), withRow({ fn: 7 }), withRow({ fn: null }),
      withRow({ task: '' }), withRow({ task: 7 }), withRow({ task: null }),
      withRow({ model: 5 }), withRow({ model: '' }), withRow({ model: undefined }),
      withRow({ level: 5 }), withRow({ level: '' }),
      withRow({ calls: -1 }), withRow({ calls: 1.5 }), withRow({ calls: '2' }), withRow({ calls: Number.NaN }),
      withRow({ microUsd: -1 }), withRow({ microUsd: 1.5 }), withRow({ microUsd: '3' }),
      withRow({ microUsd: Number.MAX_SAFE_INTEGER + 2 }),
      withRow({ answeredModel: 5 }), withRow({ answeredModel: '' }), withRow({ answeredModel: undefined }),
    ]) {
      expect(parseAdminModelsResponse(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it('refuses a damaged otherModels row', () => {
    for (const bad of [
      { ...ANSWER, otherModels: [null] }, { ...ANSWER, otherModels: [{}] },
      withOther({ fn: '' }), withOther({ fn: 2 }),
      withOther({ model: null }), withOther({ model: '' }), withOther({ model: 2 }),
      withOther({ calls: null }), withOther({ calls: -1 }), withOther({ calls: 1.5 }),
      withOther({ microUsd: null }), withOther({ microUsd: -1 }), withOther({ microUsd: '4' }),
      withOther({ answeredModel: 5 }), withOther({ answeredModel: '' }),
    ]) {
      expect(parseAdminModelsResponse(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});
