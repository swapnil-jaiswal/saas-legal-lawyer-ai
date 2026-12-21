// Hostile look at the court template loader and the stored drafts that name a court template. Every value here is
// invented (Zorvan Quillfeather, Mirel Tandakar). A stored body must never throw or refuse to open because its
// templateId is missing, empty, unknown, of the wrong case, a number or a guarded prototype key: it falls back to
// the Lucknow default. The Delhi template validates by the same schema and carries provenance for every value.
// Switching a draft between Delhi and Lucknow never mixes margins, fonts or court lines, and the Lucknow build
// output stays byte-for-byte the stored release copy.
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { loadCatalogue, parseCourtTemplate, resolveTemplate } from './courtTemplate';
import { parseMatterBody } from './matterOps';
import { COURT_TEMPLATE_DATA, DEFAULT_COURT_TEMPLATE_ID, DELHI_HC_COURT_TEMPLATE_ID } from './templateData';
import type { CourtTemplateV1 } from './courtFormat';
import { buildPart } from './parts';
import { applyPageValues } from './pageSettings';
import { effectivePageValues, readDraftPageSettings } from './pageSets';
import type { PartValues } from './export';
import type { MatterBodyV1 } from './matter';

const root = join(dirname(fileURLToPath(new URL(import.meta.url))), '..', '..', '..');
const catalogue = () => loadCatalogue(COURT_TEMPLATE_DATA);
const defaultTemplate = (): CourtTemplateV1 => {
  const found = catalogue().templates.find((t) => t.id === DEFAULT_COURT_TEMPLATE_ID);
  if (found === undefined) throw new Error('missing default template');
  return found;
};
const delhiTemplate = (): CourtTemplateV1 => {
  const found = catalogue().templates.find((t) => t.id === DELHI_HC_COURT_TEMPLATE_ID);
  if (found === undefined) throw new Error('missing delhi template');
  return found;
};

const storedBody = (templateId: unknown, withKey = true): Record<string, unknown> => ({
  kind: 'matter', version: 1, entryMode: 'interview',
  ...(withKey ? { templateId } : {}),
});

const matterFor = (templateId?: unknown, withKey = true): MatterBodyV1 => {
  const parsed = parseMatterBody(storedBody(templateId, withKey));
  if (!parsed.ok) throw new Error(parsed.errors.join('; '));
  return parsed.matter;
};

const VALUES: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null,
  caseNumber: null, deponent: null };

const partTexts = (matter: MatterBodyV1, template: CourtTemplateV1): string[] => {
  let n = 0;
  const out = buildPart('cause_title', { matter, template, labels: new Map(), values: VALUES }, () => `p${++n}`);
  return out.blocks.flatMap((block) => (block.kind === 'paragraph' || block.kind === 'heading'
    ? [block.runs.map((run) => run.text).join('')] : []));
};

describe('hostile stored templateId values', () => {
  const cases: readonly { name: string; value: unknown; withKey: boolean }[] = [
    { name: 'missing', value: undefined, withKey: false },
    { name: 'empty', value: '', withKey: true },
    { name: 'unknown', value: 'mars-orbit', withKey: true },
    { name: 'wrong case', value: 'Delhi-HC', withKey: true },
    { name: 'a number', value: 42, withKey: true },
    { name: '__proto__', value: '__proto__', withKey: true },
  ];

  for (const item of cases) {
    it(`a stored document whose templateId is ${item.name} opens and falls back to Lucknow`, () => {
      let matter: MatterBodyV1 | undefined;
      expect(() => { matter = matterFor(item.value, item.withKey); }).not.toThrow();
      const resolved = resolveTemplate(matter!.templateId, catalogue(), DEFAULT_COURT_TEMPLATE_ID);
      expect(resolved?.template.id).toBe(DEFAULT_COURT_TEMPLATE_ID);
      expect(resolved?.template.name).toContain('Lucknow');
    });
  }

  it('a raw non-string or prototype-key id handed to resolveTemplate never throws and falls back', () => {
    for (const raw of [42, null, true, {}, ['delhi-hc'], '__proto__', 'constructor', 'prototype']) {
      const resolved = resolveTemplate(raw as unknown as string | undefined, catalogue(), DEFAULT_COURT_TEMPLATE_ID);
      expect(resolved?.template.id).toBe(DEFAULT_COURT_TEMPLATE_ID);
    }
  });

  it('a missing or empty templateId is the default, not a fallback; a damaged one never blocks the body', () => {
    const missing = parseMatterBody(storedBody(undefined, false));
    expect(missing.ok).toBe(true);
    if (!missing.ok) return;
    expect(missing.matter.kind).toBe('matter');
    expect('templateId' in missing.matter).toBe(false);
    const empty = parseMatterBody(storedBody(''));
    expect(empty.ok).toBe(true);
    if (!empty.ok) return;
    expect('templateId' in empty.matter).toBe(false);
    const numeric = parseMatterBody(storedBody(42));
    expect(numeric.ok).toBe(true);
    if (!numeric.ok) return;
    expect('templateId' in numeric.matter).toBe(false);
  });
});

describe('Delhi template validates by the same schema with full provenance', () => {
  it('parses through the same loader with no rejection and every value covered by a provenance entry', () => {
    const rawDefault = COURT_TEMPLATE_DATA.find((entry) => (entry as { id?: string }).id === DEFAULT_COURT_TEMPLATE_ID);
    const rawDelhi = COURT_TEMPLATE_DATA.find((entry) => (entry as { id?: string }).id === DELHI_HC_COURT_TEMPLATE_ID);
    const parsedDefault = parseCourtTemplate(rawDefault);
    const parsedDelhi = parseCourtTemplate(rawDelhi);
    expect(parsedDefault.ok).toBe(true);
    expect(parsedDelhi.ok).toBe(true);
    if (!parsedDelhi.ok) return;

    expect(Object.keys(parsedDelhi.template)).toEqual(Object.keys(parsedDefault.ok ? parsedDefault.template : {}));
    const prov = parsedDelhi.template.provenance;
    const walk = (value: unknown, path: string, out: string[]): void => {
      if (Array.isArray(value)) {
        if (value.length === 0) { out.push(path); return; }
        value.forEach((entry, i) => walk(entry, `${path}.${i}`, out));
        return;
      }
      if (typeof value === 'object' && value !== null) {
        const keys = Object.keys(value);
        if (keys.length === 0) { out.push(path); return; }
        for (const key of keys) walk((value as Record<string, unknown>)[key], `${path}.${key}`, out);
        return;
      }
      out.push(path);
    };
    const leaves: string[] = [];
    for (const [key, value] of Object.entries(parsedDelhi.template)) {
      if (['kind', 'version', 'id', 'name', 'revision', 'provenance'].includes(key)) continue;
      walk(value, key, leaves);
    }
    expect(leaves.length).toBeGreaterThan(50);
    for (const leaf of leaves) {
      let key = leaf;
      let entry = prov[key];
      while (entry === undefined) {
        const cut = key.lastIndexOf('.');
        if (cut < 0) break;
        key = key.slice(0, cut);
        entry = prov[key];
      }
      expect(entry, leaf).toBeDefined();
      expect(typeof entry?.origin, leaf).toBe('string');
      expect(typeof entry?.confirmed, leaf).toBe('boolean');
    }
    for (const key of Object.keys(prov)) {
      const named = leaves.includes(key) || leaves.some((leaf) => leaf.startsWith(`${key}.`));
      expect(named, key).toBe(true);
    }
  });
});

describe('switching a draft between Delhi and Lucknow', () => {
  it('never mixes margins, fonts or court lines whichever court is chosen first', () => {
    const body = storedBody(DELHI_HC_COURT_TEMPLATE_ID);
    const delhiMatter = parseMatterBody(body);
    expect(delhiMatter.ok).toBe(true);
    if (!delhiMatter.ok) return;
    // Build Delhi first, from the real template through the same layering the export uses.
    const delhiResolved = resolveTemplate(delhiMatter.matter.templateId, catalogue(), DEFAULT_COURT_TEMPLATE_ID);
    expect(delhiResolved?.template.id).toBe(DELHI_HC_COURT_TEMPLATE_ID);
    const delhiApplied = applyPageValues(delhiResolved!.template,
      effectivePageValues(readDraftPageSettings(delhiMatter.matter)), 'A4');
    const delhiTexts = partTexts(delhiMatter.matter, delhiApplied.template);
    expect(delhiApplied.template.margins).toEqual({ topMm: 20, bottomMm: 20, leftMm: 40, rightMm: 40,
      headerMm: 12.7, footerMm: 12.7 });
    expect(delhiApplied.template.body.lineSpacingMultiple).toBe(1.5);
    expect(delhiTexts.join('\n')).toContain('IN THE HIGH COURT OF DELHI AT NEW DELHI');
    expect(delhiTexts.join('\n')).not.toContain('{{court}}');

    // Switch the same stored draft to Lucknow (templateId removed): no Delhi value survives.
    const lucknowMatter = parseMatterBody(storedBody(undefined, false));
    expect(lucknowMatter.ok).toBe(true);
    if (!lucknowMatter.ok) return;
    const lucknowResolved = resolveTemplate(lucknowMatter.matter.templateId, catalogue(), DEFAULT_COURT_TEMPLATE_ID);
    expect(lucknowResolved?.template.id).toBe(DEFAULT_COURT_TEMPLATE_ID);
    const lucknowApplied = applyPageValues(lucknowResolved!.template,
      effectivePageValues(readDraftPageSettings(lucknowMatter.matter)), 'A4');
    const lucknowTexts = partTexts(lucknowMatter.matter, lucknowApplied.template);
    expect(lucknowApplied.template.margins).toEqual({ topMm: 38.1, bottomMm: 25.4, leftMm: 44.45, rightMm: 12.7,
      headerMm: 12.7, footerMm: 12.7 });
    expect(lucknowApplied.template.body.lineSpacingMultiple).toBe(2);
    expect(lucknowTexts.join('\n')).not.toContain('DELHI');
    // The two templates are independent objects: laying values over one never changes the shipped template.
    applyPageValues(defaultTemplate(), { topMm: 10, fontFamily: 'Georgia' }, 'A4');
    expect(delhiTemplate().margins.leftMm).toBe(40);
    expect(delhiTemplate().body.fontFamily).toBe('Times New Roman');
    expect(delhiTemplate().causeTitle.courtLines).toEqual(['IN THE HIGH COURT OF DELHI AT NEW DELHI']);
    expect(defaultTemplate().margins.leftMm).toBe(44.45);
    expect(defaultTemplate().causeTitle.courtLines).toEqual(['{{court}}', '{{bench}}']);
  });
});

describe('Lucknow build output stays byte-identical', () => {
  let dir: string | undefined;
  afterEach(() => { if (dir !== undefined) rmSync(dir, { recursive: true, force: true }); });

  it('builds the stored clean sample with no change to its bytes', async () => {
    const mod = (await import('../../../scripts/release-check.mjs')) as unknown as {
      runReleaseCheck: (o: { build: string; template: string; samples: string; expected: string }) => Promise<{ ok: boolean; samples: { name: string; changes: unknown[] }[] }>;
    };
    dir = mkdtempSync(join(tmpdir(), 'arzi-hostile-lucknow-'));
    const samples = join(dir, 'samples');
    const expected = join(dir, 'expected');
    mkdirSync(samples, { recursive: true });
    mkdirSync(expected, { recursive: true });
    writeFileSync(join(samples, 'clean.json'), readFileSync(join(root, 'samples/matters/clean.json')));
    cpSync(join(root, 'samples/matters/expected/clean'), join(expected, 'clean'), { recursive: true });
    const r = await mod.runReleaseCheck({
      build: join(root, 'scripts/release-build.mjs'),
      template: join(root, 'packages/core/src/templateData/court-default.v1.json'),
      samples, expected,
    });
    expect(r.ok).toBe(true);
    expect(r.samples.map((sample) => sample.name)).toEqual(['clean']);
    expect(r.samples[0]?.changes).toEqual([]);
  }, 120_000);
});
