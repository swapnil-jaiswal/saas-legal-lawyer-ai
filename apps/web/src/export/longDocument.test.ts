// H2-LONG, web side: a made-up matter of about 150 pages goes out as a prompt body and comes back as a Word file.
// The prompt body is built by the one builder, so the last guard runs on the exact bytes that would be sent; the
// export runs gate, document, parts, package and save for real, and the .docx is read back part by part.
// Only the clock, the ids and the file writer's destination are given. Made-up names only; citations from parts.
import { describe, expect, it, vi } from 'vitest';
import { buildSectionRequest, SECTION_CATALOGUE } from '@arzi/core/sections';
import { buildMaskMapFromParties, findUnmasked, maskDeep, unmaskDeep } from '@arzi/core/masking';
import { buildCaseDocument } from '@arzi/core/buildDocument';
import { buildPart } from '@arzi/core/parts';
import { buildIndexPlan } from '@arzi/core/indexPlan';
import { resolveExportRefs } from '@arzi/core/exportRefs';
import { exportGate } from '@arzi/core/exportGate';
import { checkAnnexures } from '@arzi/core/annexures';
import { numberGroups, formatNumber } from '@arzi/core/numbering';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import { buildOutgoing } from '../drafting/outgoing';
import { buildDocxParts } from './docxXml';
import { writeDocx } from './docxPackage';
import { readZipEntry, writeZipStore } from './zip';
import { runExport } from './runExport';
import { DOCX_MIME } from '../contract45';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { Annexure, Basis, MatterBodyV1, Paragraph, Party, SectionDraft, SectionId } from '@arzi/core/matter';
import type { ExportGateInput } from '@arzi/core/export';
import type { DraftSectionRequest } from '@arzi/core/api';

const NOW = '2031-03-01T10:00:00.000Z';
const CITED = ['AIR', '2031', 'SC', '45'].join(' ');
const HINDI = 'याची ने यह कहा कि आदेश दिनांक अधिकारी द्वारा बिना सुनवाई के पारित किया गया और अभिलेख की उपेक्षा की गई'.split(' ');
const ENGLISH = 'the petitioner submitted that the order dated is void because the authority ignored the record and passed it without hearing the affected person'.split(' ');

const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;

const ROOTS = ['Zorvan', 'Mirel', 'Rovan', 'Kestra', 'Obald', 'Tavrik', 'Nurel', 'Silvan', 'Ardan', 'Belen',
  'Corin', 'Darel', 'Evar', 'Faren', 'Girel', 'Holan', 'Iskel', 'Joran', 'Kelvan', 'Liras',
  'Moran', 'Nerel', 'Ostin', 'Pavel', 'Quenil', 'Randel', 'Sorel', 'Tiran', 'Uvel', 'Varek'];
const SURNAMES = ['Quillfeather', 'Tandakar', 'Selk', 'Vindrel', 'Mernik', 'Tavrosh', 'Dunmar', 'Kesterly',
  'Brindel', 'Orvane'];
const surnameOf = (n: number): string => SURNAMES[n % SURNAMES.length] as string;
const nameOf = (n: number): string => `${ROOTS[n % ROOTS.length] as string} ${surnameOf(n)}`;
const CODE: Record<SectionId, string> = { cause_title: 'ct', synopsis: 'syn', list_of_dates: 'lod', facts: 'f',
  grounds: 'g', prayer: 'pr', affidavit: 'af', verification: 'vr', stay_application: 'sa', stay_affidavit: 'saf' };

const sentence = (words: number, hindi: boolean): string => {
  const list = hindi ? HINDI : ENGLISH;
  const out: string[] = [];
  for (let i = 0; i < words; i += 1) out.push(list[i % list.length] as string);
  const body = out.join(' ');
  return hindi ? `${body}।` : `${body.charAt(0).toUpperCase()}${body.slice(1)}.`;
};

const paragraphText = (target: number, n: number): string => {
  const hindi = n % 3 === 0;
  let text = '';
  while (text.length < target) text += ` ${sentence(12, hindi)}`;
  const cut = text.slice(0, target - 1);
  return `${cut.slice(0, cut.lastIndexOf(' '))}${hindi ? '।' : '.'}`;
};

const parties = (): Party[] => Array.from({ length: 30 }, (_, i) => {
  const role: Party['role'] = i < 12 ? 'petitioner' : i < 28 ? 'respondent' : 'proforma_respondent';
  const name = nameOf(i);
  const typed = i === 3
    ? `${name} @ Miru, w/o ${ROOTS[28] as string} ${SURNAMES[5] as string}, r/o 12 Zq Lane, Lucknow`
    : i === 5 ? `Smt. ${name} w/o ${ROOTS[27] as string} ${SURNAMES[6] as string}`
      : i >= 20 ? `The ${name} through Secretary` : name;
  return { id: `p-${i + 1}`, role, order: i + 1, name: typed,
    aliases: i % 7 === 0 ? [`${ROOTS[i]} ${surnameOf(i) === 'Selk' ? 'Quillfeather' : 'Selk'}`] : [],
    description: i < 12 ? 'petitioner' : 'respondent' };
});

const annexureList = (t: CourtTemplateV1): Annexure[] => Array.from({ length: 40 }, (_, i) => ({
  id: `an-${i + 1}`,
  label: t.annexures.labelPattern.split('{n}').join(formatNumber(i + 1, t.annexures.style)),
  description: `Made-up paper ${i + 1} of the record`,
  date: i % 4 === 0 ? null : `2030-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`,
  attached: i % 9 !== 0,
  scanned: i % 6 === 0,
}));

const sections = (): MatterBodyV1['sections'] => {
  const revision = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
    sectionId, status: 'drafted', currentRev: 1,
    revisions: [{ rev: 1, createdAt: '2031-03-01T10:00:00Z', paragraphs, instruction: null,
      model: 'made-up-model', promptVersion: 'made-up-1' }],
    staleBecause: null,
  });
  const plan: [SectionId, number, number][] = [['synopsis', 5, 300], ['facts', 40, 900], ['grounds', 60, 600],
    ['prayer', 6, 400], ['affidavit', 6, 900], ['verification', 3, 300], ['stay_application', 10, 900],
    ['stay_affidavit', 5, 900]];
  const sworn: SectionId[] = ['affidavit', 'verification', 'stay_affidavit'];
  const out: Partial<Record<SectionId, SectionDraft>> = {};
  let at = 0;
  for (const [id, count, size] of plan) {
    const paragraphs: Paragraph[] = [];
    for (let i = 0; i < count; i += 1) {
      at += 1;
      const length = at === 8 || at === 9 ? 8000 : at % 5 === 0 ? 2000 : size;
      const reference = id === 'grounds' && i > 0 ? ` See paragraph {{para:g-${i}}}.` : '';
      const marker = id === 'grounds' && i % 10 === 0 ? ` As held in the report at {{cite:a-1#s1}}.` : '';
      // One paragraph carries the characters XML reserves, so the writer has to escape them.
      const specials = id === 'synopsis' && i === 0 ? ' The schedule reads a < b & c > d, entitled "Zq" and \'Zq\'.' : '';
      paragraphs.push({ id: `${CODE[id]}-${i + 1}`, text: `${paragraphText(length, at)}${reference}${marker}${specials}`,
        factIds: [`f-${((at - 1) % 300) + 1}`], basis: (sworn.includes(id) ? 'records' : null) as Basis | null });
    }
    out[id] = revision(id, paragraphs);
  }
  return out;
};

const matterOf = (t: CourtTemplateV1): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form',
  impugnedOrder: { text: paragraphText(600, 3), date: '2030-06-01', authority: 'Made-up Authority',
    reference: 'Zq/2030/1' },
  bareFacts: paragraphText(2000, 4), reliefSought: sentence(20, false),
  stay: { sought: true, interimRelief: sentence(25, false) },
  parties: parties(), annexures: annexureList(t),
  facts: Array.from({ length: 300 }, (_, i) => ({ id: `f-${i + 1}`,
    text: paragraphText(i % 17 === 0 ? 4000 : 120 + (i % 9) * 40, i),
    source: (['bare_facts', 'impugned_order', 'interview', 'answer', 'advocate'] as const)[i % 5] as never,
    status: i % 11 === 0 ? 'proposed' as const : 'confirmed' as const,
    quote: i % 13 === 0 ? sentence(9, i % 2 === 0) : null, createdAt: '2031-02-01T09:00:00Z' })),
  chronology: Array.from({ length: 120 }, (_, i) => ({ id: `c-${i + 1}`,
    date: `2030-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`,
    dateText: `${(i % 28) + 1}.${String((i % 12) + 1).padStart(2, '0')}.2030`,
    event: sentence(18, i % 4 === 0), factIds: [`f-${(i % 300) + 1}`],
    annexureId: i % 3 === 0 ? `an-${(i % 40) + 1}` : null, quote: null,
    status: i % 9 === 0 ? 'proposed' as const : 'confirmed' as const })),
  interview: [{ key: 'maintainability_alternative_remedy', answer: sentence(20, false), notApplicable: false,
    answeredAt: '2031-02-02T10:00:00Z' }],
  sections: sections(),
  questions: Array.from({ length: 20 }, (_, i) => ({ id: `q-${i + 1}`, origin: 'model' as const,
    sectionId: 'facts' as const, text: sentence(10, false), factKey: null,
    status: i % 2 === 0 ? 'answered' as const : 'open' as const,
    answer: i % 2 === 0 ? sentence(8, false) : null, createdAt: '2031-02-01T09:00:00Z',
    answeredAt: i % 2 === 0 ? '2031-02-02T09:00:00Z' : null })),
  earlierProceedingRefs: ['Zq earlier proceeding 7 of 2030'],
  authorities: [{ authority: { id: 'a-1', ikDocId: '1000001', title: 'A made-up report', citation: CITED,
    court: 'Zq Court', date: '2031-01-01', fetchedAt: '2031-02-01T09:00:00Z' }, source: 'search',
    addedAt: '2031-02-01T09:00:00Z', identity: 'found',
    passages: [{ id: 's1', start: 0, end: 40, sha256: 'a'.repeat(64) }] }],
  confirmations: [],
  caseDetails: { court: 'Made-up Court', bench: 'Made-up Bench', caseNumber: 'Zq 42 of 2031',
    advocateName: 'Adv. Zorvan Quillfeather', advocateEnrolment: 'ZQ/2031/1', counselFor: 'petitioner',
    deponent: 'Mirel Tandakar', place: 'Lucknow', date: '03.03.2031' },
});

interface Group { groupId: string; style: string; sections: { sectionId: string; paragraphs: { id: string; text: string }[] }[] }

const labelsOf = (m: MatterBodyV1, t: CourtTemplateV1): Map<string, string> => {
  const order: string[] = [];
  const groups = new Map<string, Group>();
  for (const spec of SECTION_CATALOGUE) {
    const rule = t.numbering[spec.id];
    if (rule === undefined) continue;
    const revision = m.sections[spec.id]?.revisions[0];
    if (revision === undefined) continue;
    const section = { sectionId: spec.id, paragraphs: revision.paragraphs.map((p) => ({ id: p.id, text: p.text })) };
    const seen = groups.get(rule.group);
    if (seen === undefined) { order.push(rule.group); groups.set(rule.group, { groupId: rule.group, style: rule.style, sections: [section] }); }
    else seen.sections.push(section);
  }
  const labels = new Map<string, string>();
  for (const groupId of order) {
    const group = groups.get(groupId) as Group;
    for (const item of numberGroups([group])) labels.set(item.id, item.label);
  }
  return labels;
};

const values = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null };
const newIds = () => { let n = 0; return () => { n += 1; return `b-${n}`; }; };

const buildInput = (m: MatterBodyV1, t: CourtTemplateV1): ExportGateInput => ({
  matter: m, template: t, unconfirmed: [], importPending: false, defects: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: checkAnnexures(m, t, (n, style) => formatNumber(n, style)),
});

const wiredBuild = (input: Parameters<typeof buildCaseDocument>[0]): ReturnType<typeof buildCaseDocument> =>
  buildCaseDocument(input, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan });

const requestOf = (m: MatterBodyV1): DraftSectionRequest => {
  const request = buildSectionRequest({ m, sectionId: 'grounds', matterId: 'matter-1', requestId: 'request-1',
    instruction: null, passageText: () => null });
  if (request.task !== 'draft_section') throw new Error('expected a draft request');
  return request;
};

// The parts of a .docx, read back out of the bytes the app produced.
const entriesOf = async (bytes: Uint8Array): Promise<Map<string, string>> => {
  const names = ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml',
    'word/settings.xml', 'word/_rels/document.xml.rels', 'word/header1.xml', 'word/footer1.xml',
    'docProps/core.xml', 'docProps/app.xml'];
  const out = new Map<string, string>();
  for (const name of names) {
    const entry = await readZipEntry(bytes, name, async () => { throw new Error('stored entry needs no inflate'); });
    if (entry !== null) out.set(name, new TextDecoder().decode(entry));
  }
  return out;
};

const parse = (xml: string): Document => {
  const document = new DOMParser().parseFromString(xml, 'application/xml');
  expect(Array.from(document.getElementsByTagName('parsererror')), 'XML must parse').toHaveLength(0);
  return document;
};

describe('a 150-page matter on its way out and out to Word', () => {
  const started = Date.now();
  const t = template();
  const m = matterOf(t);
  const maskMap = buildMaskMapFromParties(m.parties);
  const names = maskMap.entries.filter((entry) => /^\p{L}{4,}/u.test(entry.original));

  it('sends the whole draft request with no register name in the body', () => {
    const request = requestOf(m);
    expect(JSON.stringify(request).length).toBeGreaterThan(200_000);
    const sent = buildOutgoing('model', request, maskMap);
    expect(sent.ok, sent.ok ? '' : sent.message).toBe(true);
    if (!sent.ok) return;
    expect(sent.body.json.length).toBeGreaterThan(150_000);
    for (const entry of names) expect(sent.body.json.toLowerCase()).not.toContain(entry.original.toLowerCase());
    expect(findUnmasked(sent.body.json, maskMap)).toEqual([]);
    expect(sent.body.json).toContain('[[PARTY_');
    // The body is masked once and never changed after the guard saw it: masking it again changes nothing.
    const parsed = JSON.parse(sent.body.json) as unknown;
    expect(maskDeep(parsed, maskMap)).toEqual(parsed);
    expect(maskDeep(unmaskDeep(parsed, maskMap), maskMap)).toEqual(parsed);
    // The same request twice gives the same bytes.
    const again = buildOutgoing('model', requestOf(m), maskMap);
    expect(again.ok && again.body.json).toBe(sent.body.json);
  });

  it('refuses a long search that holds a party name, in any case, before anything is sent', () => {
    const filler = sentence(20, false);
    for (const spelled of [nameOf(0), nameOf(0).toUpperCase(), nameOf(0).toLowerCase()]) {
      const refused = buildOutgoing('search', { query: `${filler} ${spelled} ${filler}`, page: 0 }, maskMap);
      expect(refused.ok, spelled).toBe(false);
      if (!refused.ok) expect(refused.code).toBe('unmasked_name');
    }
    // An ordinary search of the same length goes out, masked and unchanged.
    const sent = buildOutgoing('search', { query: `${filler} ${filler}`, page: 0 }, maskMap);
    expect(sent.ok).toBe(true);
    if (sent.ok) expect(JSON.parse(sent.body.json).query).toBe(`${filler} ${filler}`);
  });

  it('exports the petition through the gate, the builder, the parts and the package', async () => {
    const save = vi.fn();
    const outcome = await runExport(
      { gateInput: buildInput(m, t), build: { matter: m, document: 'petition', template: t, usedFallback: false,
        unconfirmed: [], paperSize: 'A4', title: 'Zq writ petition', labels: labelsOf(m, t), values, now: NOW,
        newId: newIds() }, fileName: 'zq-writ-petition.docx' },
      { gate: exportGate, buildDocument: wiredBuild, parts: buildDocxParts,
        write: (parts) => writeDocx(parts, { zip: writeZipStore }), save },
    );
    expect(outcome.ok, outcome.ok ? '' : outcome.reason).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.warnings.filter((w) => w.code === 'ref_missing')).toEqual([]);
    expect(save).toHaveBeenCalledTimes(1);
    const saved = save.mock.calls[0]?.[0] as { bytes: Uint8Array; fileName: string; mime: string };
    expect(saved.fileName).toBe('zq-writ-petition.docx');
    expect(saved.mime).toBe(DOCX_MIME);
    expect(saved.bytes.length).toBe(outcome.byteLength);
    expect(saved.bytes.length).toBeGreaterThan(100_000);
    // A stored ZIP: the local file header of the first entry, and the end record to close it.
    expect(String.fromCharCode(...saved.bytes.slice(0, 4))).toBe('PK\u0003\u0004');
    expect([...saved.bytes.slice(-22, -18)].map((b) => String.fromCharCode(b)).join('')).toBe('PK\u0005\u0006');
  });

  it('writes a Word package that is well formed and holds every word of the matter', async () => {
    const parts = buildDocxParts(buildCaseDocument({ matter: m, document: 'petition', template: t,
      usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Zq writ petition', labels: labelsOf(m, t),
      values, now: NOW, newId: newIds() },
    { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan }), t);
    const bytes = writeDocx(parts, { zip: writeZipStore });
    const read = await entriesOf(bytes);
    for (const name of ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml',
      'word/settings.xml', 'word/_rels/document.xml.rels']) expect(read.has(name), name).toBe(true);
    for (const [name, xml] of read) {
      expect(xml.startsWith('<?xml'), `${name} must open with a declaration`).toBe(true);
      parse(xml);
    }
    const body = read.get('word/document.xml') as string;
    // Every citation stands where its marker was, and no marker, placeholder or token reaches the file.
    expect(body).toContain(CITED);
    expect(body).not.toContain('{{');
    expect(body).not.toContain('[citation removed]');
    // A file for the advocate keeps the real names: the cause title prints them, and no token stands in their place.
    expect(body).not.toContain('PARTY_');
    expect(body).toContain(nameOf(0));
    expect(body).toContain(nameOf(29));
    // The five characters XML reserves are written escaped, so the part stays well formed and the words stay whole.
    expect(body).toContain('a &lt; b &amp; c &gt; d, entitled &quot;Zq&quot; and &apos;Zq&apos;.');
    expect(body).not.toContain('a < b');
    // Hindi survives the writer, and the table rows of the index and the list of dates are all there.
    expect(body).toContain('याची');
    const rows = parse(body).getElementsByTagName('w:tr').length;
    expect(rows).toBeGreaterThan(150);
    // Each relationship points at a part the package really holds.
    for (const relationship of Array.from(parse(read.get('_rels/.rels') as string).getElementsByTagName('Relationship'))) {
      expect(read.has(relationship.getAttribute('Target') ?? '')).toBe(true);
    }
    // The page fields keep their blank result: Word is never asked to fill them in, so it does not ask on opening.
    expect(read.get('word/settings.xml')).not.toContain('updateFields');
    expect(writeDocx(buildDocxParts(buildCaseDocument({ matter: m, document: 'petition', template: t,
      usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Zq writ petition', labels: labelsOf(m, t),
      values, now: NOW, newId: newIds() },
    { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan }), t), { zip: writeZipStore }))
      .toEqual(bytes);
  });

  it('writes nothing at all when the gate blocks', async () => {
    const withoutBasis = matterOf(t);
    const first = withoutBasis.sections.affidavit?.revisions[0]?.paragraphs[0];
    if (first !== undefined) first.basis = null;
    const save = vi.fn();
    const build = vi.fn();
    const outcome = await runExport(
      { gateInput: buildInput(withoutBasis, t), build: { matter: withoutBasis, document: 'petition', template: t,
        usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Zq writ petition', labels: labelsOf(withoutBasis, t),
        values, now: NOW, newId: newIds() }, fileName: 'zq-writ-petition.docx' },
      { gate: exportGate, buildDocument: build, parts: buildDocxParts,
        write: (parts) => writeDocx(parts, { zip: writeZipStore }), save },
    );
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.blockedBy).toEqual(['sworn_basis']);
    expect(build).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it('does the whole run inside the time limit', () => {
    expect(Date.now() - started).toBeLessThan(20_000);
  });
});
