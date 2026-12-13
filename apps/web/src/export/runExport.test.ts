import { describe, expect, it, vi } from 'vitest';
import { runExport } from './runExport';
import { DOCX_MIME } from '../contract45';
import type { DocxParts, RunExport } from '../contract45';
import type { CaseDocument, ExportWarning } from '@arzi/core/document';
import type { ExportGate, ExportGateInput } from '@arzi/core/export';

type Input = Parameters<RunExport>[0];
type Deps = Parameters<RunExport>[1];

// Opaque made-up inputs: runExport only passes them on.
const template = { id: 'made-up-template' } as unknown as Input['build']['template'];
const gateInput = { marker: 'gate-input' } as unknown as ExportGateInput;
// The matter is the draft being built: runExport reads its own language choice from it.
const build = { marker: 'build-input', template, matter: { draftLanguage: 'en' } } as unknown as Input['build'];
const warnings: ExportWarning[] = [{ code: 'template_unconfirmed', detail: 'margins.topMm' }, { code: 'annexure_gap', detail: 'ann-2' }];
const doc = { kind: 'case-document', warnings, sections: [] } as unknown as CaseDocument;
const parts: DocxParts = new Map([['[Content_Types].xml', '<x/>']]);
const bytes = Uint8Array.of(80, 75, 3, 4, 9, 9, 9);
const pass: ExportGate = { canExport: true, items: [{ id: 'citations', status: 'pass', detail: [] }], blockedBy: [] };
const input: Input = { gateInput, build, fileName: 'zorvan-writ.docx' };

function deps(over: Partial<Deps> = {}) {
  const calls: string[] = [];
  const d: Deps = {
    gate: vi.fn(() => { calls.push('gate'); return pass; }),
    buildDocument: vi.fn(() => { calls.push('build'); return doc; }),
    parts: vi.fn(() => { calls.push('parts'); return parts; }),
    write: vi.fn(() => { calls.push('write'); return bytes; }),
    save: vi.fn(() => { calls.push('save'); }),
    ...over,
  };
  return { d, calls };
}
const boom = () => { throw new Error('Mirel Tandakar internal detail'); };

// A small document model holding text that must never reach a part: a whole placeholder, a half token, a typed
// bracket pair and a lone closing bracket, in a run, a label, a column label and a cell.
const texty = (texts: { run?: string; label?: string; column?: string; cell?: string }): CaseDocument => {
  const run = texts.run ?? 'plain';
  const label = texts.label ?? null;
  const column = texts.column ?? 'col';
  const cell = texts.cell ?? 'cell';
  return {
    kind: 'case-document', version: 1, document: 'petition', title: 'T', templateId: 'made-up', templateRevision: 1,
    paperSize: 'A4', builtAt: '2030-01-10T10:00:00.000Z', bookmarks: [],
    warnings: [],
    sections: [{ id: 's1', sectionId: 'facts', part: null, startOnNewPage: false, blocks: [
      { kind: 'paragraph', id: 'p1', label, runs: [{ text: run, use: null, bold: false, italic: false }],
        align: 'justify', keepWithNext: false, bookmark: null },
      { kind: 'table', id: 't1', bookmark: null,
        columns: [{ label: column, widthPct: 100, align: 'left' }],
        rows: [{ header: false, cells: [{ value: { text: cell }, bold: false }] }] },
    ] }],
  } as unknown as CaseDocument;
};

describe('runExport', () => {
  it('runs gate, build, parts, write, save in order and reports the file', async () => {
    const { d, calls } = deps();
    const out = await runExport(input, d);
    expect(calls).toEqual(['gate', 'build', 'parts', 'write', 'save']);
    expect(out).toEqual({ ok: true, fileName: 'zorvan-writ.docx', byteLength: bytes.length, warnings });
  });

  it('passes each step the right input', async () => {
    const { d } = deps();
    await runExport(input, d);
    expect(d.gate).toHaveBeenCalledWith(gateInput);
    expect(d.buildDocument).toHaveBeenCalledWith(build);
    // The draft's language settings are the third argument; this draft chose English, so there are none.
    expect(d.parts).toHaveBeenCalledWith(doc, template, null);
    expect(d.write).toHaveBeenCalledWith(parts);
    expect(d.save).toHaveBeenCalledTimes(1);
    expect(d.save).toHaveBeenCalledWith({ bytes, fileName: 'zorvan-writ.docx', mime: DOCX_MIME });
  });

  it('a blocked gate returns blockedBy and calls nothing else', async () => {
    const blocked: ExportGate = { canExport: false, blockedBy: ['citations', 'import_pending'],
      items: [{ id: 'citations', status: 'block', detail: ['a1'] }, { id: 'import_pending', status: 'block', detail: [] }] };
    const { d, calls } = deps({ gate: vi.fn(() => blocked) });
    const out = await runExport(input, d);
    expect(out).toEqual({ ok: false, reason: 'gate_blocked', blockedBy: ['citations', 'import_pending'] });
    expect(calls).toEqual([]);
  });

  it('gate warnings alone do not stop the export', async () => {
    const warn: ExportGate = { canExport: true, blockedBy: [], items: [{ id: 'format_unconfirmed', status: 'warn', detail: ['margins'] }] };
    const { d, calls } = deps({ gate: vi.fn(() => warn) });
    expect((await runExport(input, d)).ok).toBe(true);
    expect(calls).toContain('save');
  });

  it('a throw while building the document is build_failed, nothing written or saved', async () => {
    const { d, calls } = deps({ buildDocument: vi.fn(boom) });
    await expect(runExport(input, d)).resolves.toEqual({ ok: false, reason: 'build_failed', blockedBy: [] });
    expect(calls).toEqual(['gate']);
  });

  it('a throw while making the parts fails the export with no write and no save', async () => {
    const { d, calls } = deps({ parts: vi.fn(boom) });
    const out = await runExport(input, d);
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(['build_failed', 'write_failed']).toContain(out.reason);   // the contract leaves which of the two open
    expect(out.blockedBy).toEqual([]);
    expect(calls).toEqual(['gate', 'build']);
  });

  it('a throw while writing the bytes is write_failed and nothing is saved', async () => {
    const { d, calls } = deps({ write: vi.fn(boom) });
    await expect(runExport(input, d)).resolves.toEqual({ ok: false, reason: 'write_failed', blockedBy: [] });
    expect(calls).not.toContain('save');
  });

  it('a throw while saving is save_failed', async () => {
    const { d } = deps({ save: vi.fn(boom) });
    await expect(runExport(input, d)).resolves.toEqual({ ok: false, reason: 'save_failed', blockedBy: [] });
  });

  it('byteLength is the length of the bytes written, whatever the size', async () => {
    const big = new Uint8Array(123_457);
    const { d } = deps({ write: vi.fn(() => big) });
    const out = await runExport(input, d);
    expect(out).toMatchObject({ ok: true, byteLength: 123_457 });
  });

  it('document warnings pass through unchanged and in order', async () => {
    const { d } = deps();
    const out = await runExport(input, d);
    if (!out.ok) throw new Error('expected ok');
    expect(out.warnings).toEqual([{ code: 'template_unconfirmed', detail: 'margins.topMm' }, { code: 'annexure_gap', detail: 'ann-2' }]);
  });

  it('an outcome carries codes only, never message text or error detail', async () => {
    for (const over of [{}, { buildDocument: vi.fn(boom) }, { write: vi.fn(boom) }, { save: vi.fn(boom) }]) {
      const out = await runExport(input, deps(over).d);
      expect(Object.keys(out).sort()).toEqual(out.ok ? ['byteLength', 'fileName', 'ok', 'warnings'] : ['blockedBy', 'ok', 'reason']);
      expect(JSON.stringify(out)).not.toContain('Tandakar');
    }
  });
});

describe('runExport: tokens never reach a part', () => {
  const NO_DELIMITERS = /\{\{|\}\}|\[\[|\]\]/;

  it('sweeps every text field of the document before the parts function sees it', async () => {
    const draft = texty({ run: 'A {{token}} then [[note]] then ]] alone', label: '4{{x}}.',
      column: 'What [[kept]]', cell: 'See {{cite:a1#p1' });
    const seen: CaseDocument[] = [];
    const { d } = deps({ buildDocument: vi.fn(() => draft),
      parts: vi.fn((x: CaseDocument) => { seen.push(x); return parts; }) });
    const out = await runExport(input, d);
    expect(out.ok).toBe(true);
    const handed = seen[0] as CaseDocument;
    const all = JSON.stringify(handed);
    expect(all).not.toMatch(NO_DELIMITERS);
    expect(all).toContain('note');
    expect(all).toContain('kept');
    expect(all).toContain('A ');
    expect(all).toContain('then ');
    expect(all).toContain('alone');
    // The same object the build produced is not edited: the caller's document keeps its text.
    expect(draft.sections[0]?.blocks[0]).toMatchObject({ runs: [{ text: 'A {{token}} then [[note]] then ]] alone' }] });
  });

  it('reports one warning when it had to remove a token from the text', async () => {
    const draft = texty({ run: 'A {{token}} here' });
    const { d } = deps({ buildDocument: vi.fn(() => draft) });
    const out = await runExport(input, d);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.warnings.filter((w) => w.code === 'ref_missing').length).toBe(1);
  });

  it('adds no warning when the text holds nothing to remove', async () => {
    const draft = texty({ run: 'Plain invented words' });
    const { d } = deps({ buildDocument: vi.fn(() => draft) });
    const out = await runExport(input, d);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.warnings).toEqual([]);
  });

  it('sweeps the template lines that go into a header or footer part', async () => {
    const t = { id: 'made-up', header: { lines: ['Zq {{court}} [[note]]'], align: 'left' }, footer: null };
    const seen: unknown[] = [];
    const { d } = deps({ parts: vi.fn((_x: CaseDocument, tt: unknown) => { seen.push(tt); return parts; }) });
    const out = await runExport({ ...input, build: { ...input.build, template: t as unknown as Input['build']['template'] } }, d);
    expect(out.ok).toBe(true);
    expect(JSON.stringify(seen[0])).not.toMatch(NO_DELIMITERS);
    expect(JSON.stringify(seen[0])).toContain('note');
    // Nothing outside those lines is changed, so the template identity stays as it was.
    expect(seen[0]).toMatchObject({ id: 'made-up' });
  });

  it('cleans a marker split across two runs, keeping the paragraph words in one run', async () => {
    const draft = {
      kind: 'case-document', version: 1, document: 'petition', title: 'T', templateId: 'made-up', templateRevision: 1,
      paperSize: 'A4', builtAt: '2030-01-10T10:00:00.000Z', bookmarks: [], warnings: [],
      sections: [{ id: 's1', sectionId: 'facts', part: null, startOnNewPage: false, blocks: [
        { kind: 'paragraph', id: 'p1', label: null, align: 'justify', keepWithNext: false, bookmark: null, runs: [
          { text: 'before {{', use: null, bold: false, italic: false },
          { text: 'court}} and [[no', use: 'extract', bold: true, italic: false },
          { text: 'te]] after', use: null, bold: false, italic: false },
        ] },
      ] }],
    } as unknown as CaseDocument;
    const seen: CaseDocument[] = [];
    const { d } = deps({ buildDocument: vi.fn(() => draft),
      parts: vi.fn((x: CaseDocument) => { seen.push(x); return parts; }) });
    const out = await runExport(input, d);
    expect(out.ok).toBe(true);
    const runs = (seen[0] as CaseDocument).sections[0]?.blocks[0];
    expect(runs?.kind).toBe('paragraph');
    if (runs?.kind !== 'paragraph') return;
    const joined = runs.runs.map((r) => r.text).join('');
    expect(joined).not.toMatch(NO_DELIMITERS);
    expect(joined).toBe(`before ${'__________'} and note after`);
  });

  it('writes the parts exactly as the parts function returned them, so no markup is edited', async () => {
    const markup: DocxParts = new Map([
      ['[Content_Types].xml', '<Types Keep="{{keep}}"><Override PartName="/word/document.xml"/></Types>'],
      ['word/document.xml', '<w:document w:val="a [[b]] c"><w:body/></w:document>'],
    ]);
    const { d } = deps({ parts: vi.fn(() => markup) });
    await runExport(input, d);
    const written = vi.mocked(d.write).mock.calls[0]?.[0] as DocxParts;
    expect(written.get('[Content_Types].xml')).toBe('<Types Keep="{{keep}}"><Override PartName="/word/document.xml"/></Types>');
    expect(written.get('word/document.xml')).toBe('<w:document w:val="a [[b]] c"><w:body/></w:document>');
  });
});

// ---- a token is never printed as the number it holds ----------------------------------------------------------
describe('runExport: a token that reached the document model', () => {
  const token = ['[[PARTY_', '1', ']]'].join('')
  it('refuses the file and names the item that blocks it', async () => {
    const draft = texty({ run: `The petitioner ${token} filed it` })
    const { d, calls } = deps({ buildDocument: vi.fn(() => draft) })
    const out = await runExport(input, d)
    expect(out).toEqual({ ok: false, reason: 'gate_blocked', blockedBy: ['token_unknown'] })
    expect(d.buildDocument).toHaveBeenCalledTimes(1)
    expect(calls).toEqual(['gate'])
    expect(d.save).not.toHaveBeenCalled()
  })

  it('refuses a token in a cell of a table and in a label just as firmly', async () => {
    for (const texts of [{ cell: `Reply of ${token}` }, { label: `${token}.` }]) {
      const { d } = deps({ buildDocument: vi.fn(() => texty(texts)) })
      const out = await runExport(input, d)
      expect(out, JSON.stringify(texts)).toEqual({ ok: false, reason: 'gate_blocked', blockedBy: ['token_unknown'] })
      expect(d.parts, JSON.stringify(texts)).not.toHaveBeenCalled()
    }
  })

  it('writes the file when the words in brackets are words', async () => {
    const note = ['[[', 'the note', ']]'].join('')
    const { d } = deps({ buildDocument: vi.fn(() => texty({ run: `See ${note} for the rest` })) })
    const out = await runExport(input, d)
    expect(out.ok).toBe(true)
  })
})
