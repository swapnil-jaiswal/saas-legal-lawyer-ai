// Release-check style test for the Delhi High Court template: the real template file loads through the real
// validation and export code (not a fixture), builds the invented clean sample deterministically, and prints the
// Delhi court lines and margins in the Word XML. Stored expected outputs of the Lucknow default are untouched.
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

interface Report { ok: boolean; samples: { name: string; deterministic: boolean; missing: boolean; blocked?: string[];
  changes: { part: string; element: string; attribute: string | null }[] }[]; problems?: string[] }
type RunReleaseCheck = (o: { build: string; template: string; samples: string; expected: string; update?: boolean })
  => Promise<Report>;

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const realBuild = join(root, 'scripts/release-build.mjs');
const delhiTemplate = join(root, 'packages/core/src/templateData/court-delhi-hc.v1.json');
const cleanSample = join(root, 'samples/matters/clean.json');

let dir: string;
afterEach(() => { if (dir !== undefined) rmSync(dir, { recursive: true, force: true }); });

describe('Delhi High Court template release check', () => {
  it('loads, validates and builds the clean sample with the Delhi court lines and margins', async () => {
    const mod = (await import('./release-check.mjs')) as unknown as { runReleaseCheck: RunReleaseCheck };
    dir = mkdtempSync(join(tmpdir(), 'arzi-delhi-'));
    const samples = join(dir, 'samples');
    const expected = join(dir, 'expected');
    mkdirSync(samples, { recursive: true });
    mkdirSync(expected, { recursive: true });
    const matter = JSON.parse(readFileSync(cleanSample, 'utf8')) as Record<string, unknown>;
    matter.templateId = 'delhi-hc';
    writeFileSync(join(samples, 'clean.json'), JSON.stringify(matter));

    const r = await mod.runReleaseCheck({ build: realBuild, template: delhiTemplate, samples, expected, update: true });
    expect(r.ok).toBe(true);
    expect(r.samples.map((sample) => sample.name)).toEqual(['clean']);
    expect(r.samples[0]?.blocked ?? []).toEqual([]);
    expect(r.samples[0]?.deterministic).toBe(true);
    expect(r.samples[0]?.missing).toBe(false);

    // Every part the sample produced was stored, and the petition prints the Delhi court line and margins.
    const petitionDir = join(expected, 'clean', 'petition', 'word');
    expect(readdirSync(petitionDir)).toContain('document.xml');
    const documentXml = readFileSync(join(petitionDir, 'document.xml'), 'utf8');
    expect(documentXml).toContain('IN THE HIGH COURT OF DELHI AT NEW DELHI');
    expect(documentXml).not.toContain('LUCKNOW');
    expect(documentXml).toContain('w:left="2268"');
    expect(documentXml).toContain('w:right="2268"');
    expect(documentXml).toContain('w:top="1134"');
    expect(documentXml).toContain('w:bottom="1134"');
    const stylesXml = readFileSync(join(petitionDir, 'styles.xml'), 'utf8');
    expect(stylesXml).toContain('Times New Roman');
    expect(stylesXml).toContain('w:sz w:val="28"');
    expect(stylesXml).toContain('w:line="360"');

    // The stay application of the same sample prints the Delhi court heading and Delhi wording, with no blank court
    // or bench placeholder lines and none of the Lucknow wording.
    const stayDir = join(expected, 'clean', 'stay', 'word');
    expect(readdirSync(stayDir)).toContain('document.xml');
    const stayXml = readFileSync(join(stayDir, 'document.xml'), 'utf8');
    expect(stayXml).not.toContain('LUCKNOW');
    expect(stayXml).not.toContain('Civil Misc. Stay Application');
    const stayRuns = [...stayXml.matchAll(/<w:t>([\s\S]*?)<\/w:t>/g)].map((match) => match[1]!.trim());
    const titleAt = stayRuns.indexOf('IN THE HIGH COURT OF DELHI AT NEW DELHI');
    expect(titleAt).toBeGreaterThanOrEqual(0);
    expect(stayRuns.slice(titleAt, titleAt + 3)).toEqual([
      'IN THE HIGH COURT OF DELHI AT NEW DELHI', 'C.M. Application No. __________', 'In re:',
    ]);

    // A second run over the stored XML is clean: the same template and sample give the same bytes.
    const again = await mod.runReleaseCheck({ build: realBuild, template: delhiTemplate, samples, expected });
    expect(again.ok).toBe(true);
    expect(again.samples[0]?.changes).toEqual([]);
  }, 120_000);
});
