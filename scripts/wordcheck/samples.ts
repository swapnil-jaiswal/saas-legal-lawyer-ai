// One .docx for every type of document, every page set and both languages, through the app's real export code
// (buildCaseDocument → buildDocxParts → writeDocx), plus expect.json beside them. Invented facts only, and every value
// a fixed one, so two runs give the same bytes.
//
// The pages are cut by the sample itself: a page-break block is written before a block that would arrive on a page
// more than 45 per cent full (expect.ts, withPageBreaks). Word still lays the text out and still decides where each
// line ends; what the break fixes is which paragraph belongs to which page, so a paragraph that moves to another page
// is a real change and not a guess about Word's line filling.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index'
import { buildCaseDocument } from '@arzi/core/buildDocument'
import { buildIndexPlan } from '@arzi/core/indexPlan'
import { buildPart } from '@arzi/core/parts'
import { resolveExportRefs } from '@arzi/core/exportRefs'
import { paragraphLabels } from '@arzi/core/paragraphLabels'
import { applyPageValues } from '@arzi/core/pageSettings'
import { loadCatalogue, resolveTemplate } from '@arzi/core/courtTemplate'
import { COURT_TEMPLATE_DATA, DEFAULT_COURT_TEMPLATE_ID } from '@arzi/core/templateData'
import { HINDI_SETTINGS_DATA, languageSettingsFor, parseLanguageSettings } from '@arzi/core/draftLanguage'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import type { DocTypeDefinition } from '@arzi/core/doctype'
import type { MatterBodyV1, SectionDraft, SectionId } from '@arzi/core/matter'
import type { PaperSize } from '@arzi/core/types'
import type { PageValues } from '@arzi/core/pageFormat'
import { buildDocxParts } from '../../apps/web/src/export/docxXml'
import { writeDocx } from '../../apps/web/src/export/docxPackage'
import { writeZipStore } from '../../apps/web/src/export/zip'
import { EXPECT_KIND, EXPECT_VERSION, expectFor, pagePlan, withPageBreaks } from './expect'
import type { ExpectDoc, ExpectFile } from './expect'

/**
 * The document cut into pages a person can look at. A page is normally allowed to fill to 45 per cent of the text
 * height, which leaves Word twice the room it needs; a file that would then stand on fewer than three pages is cut
 * smaller and smaller until it stands on three, so the check always has three pages to read.
 */
function cutIntoPages(doc: ReturnType<typeof buildCaseDocument>, template: CourtTemplateV1,
  least = 3): ReturnType<typeof buildCaseDocument> {
  let best = doc
  for (const fraction of [0.45, 0.3, 0.2, 0.12, 0.05]) {
    best = withPageBreaks(doc, template, fraction)
    if (pagePlan(best).length >= least) return best
  }
  return best
}

export const LANGUAGES = ['en', 'hi'] as const
export type SampleLang = (typeof LANGUAGES)[number]

/** A named set of page values, laid over the shipped template by the app's own applyPageValues. */
export interface PageSetSpec { id: string; title: string; paperSize: PaperSize; values: PageValues }

export const PAGE_SETS: readonly PageSetSpec[] = [
  { id: 'standard', title: 'Standard A4', paperSize: 'A4', values: {} },
  { id: 'legal', title: 'Legal paper', paperSize: 'legal', values: { paper: { size: 'legal' } } },
  {
    id: 'compact', title: 'Compact A4', paperSize: 'A4',
    values: {
      paper: { size: 'A4' }, topMm: 20, bottomMm: 20, leftMm: 25, rightMm: 20, headerMm: 10, footerMm: 10,
      fontFamily: 'Times New Roman', fontSizePt: 12, lineSpacingMultiple: 1.5, spaceAfterPt: 0,
      firstLineIndentMm: 0, alignment: 'left',
    },
  },
]

const NOW = '2099-01-02T10:00:00.000Z'
const FILE_DATE = '2099-06-01'

/** The name of one sample's file: type, page set and language, and nothing of the matter. */
export const sampleFile = (documentType: string, pageSet: string, language: SampleLang): string =>
  `${documentType}-${pageSet}-${language}.docx`

// ---- the invented matter ------------------------------------------------------------------------------------------
// Short sentences, so every paragraph stands on one line at the standard page and the page plan stays exact. Every
// name, number and date is made up, as the worker rules ask.
interface SampleText { name: string; assistant: string; officer: string; office: string; place: string; court: string;
  bench: string; caseNumber: string; licence: string; dateOne: string; dateTwo: string;
  sectionText: Record<string, string>; facts: string[] }

const ENGLISH: SampleText = {
  name: 'Zorvan Quillfeather', assistant: 'Mirel Tandakar', officer: 'Rovan Selk', office: 'Made-up Licensing Office',
  place: 'Made-up city', court: 'Made-up High Court', bench: 'Made-up Bench', caseNumber: 'Made-up case 7 of 2099',
  licence: 'made-up licence 41 of 2098', dateOne: '2 January 2099', dateTwo: '2 May 2099',
  sectionText: {
    synopsis: 'This file asks the Court to set aside a made-up order of 2 May 2099.',
    facts: 'Zorvan Quillfeather holds a made-up seed licence numbered 41 of 2098.',
    grounds: 'The made-up order was passed without a reasoned hearing.',
    prayer: 'Set aside the made-up order of 2 May 2099.',
    affidavit: 'I say that the facts above are true to my knowledge.',
    verification: 'Verified at Made-up city on 1 June 2099.',
    stay_application: 'Stay the made-up order until this file is decided.',
    stay_affidavit: 'I say that the made-up shop stops trading while the order stands.',
    list_of_dates: 'The made-up order was passed on 2 May 2099.',
    chron_two: 'A made-up order was passed by the office.',
    cause_title: 'Petition under Article 226 of the Constitution.',
  },
  facts: ['The made-up shop of Zorvan Quillfeather was inspected on 4 April 2099.',
    'A made-up show-cause notice was served on 11 April 2099.'],
}

const HINDI: SampleText = {
  name: 'ज़ोरवन क्विलफ़ेदर', assistant: 'मिरेल तंडाकर', officer: 'रोवन सेल्क', office: 'काल्पनिक लाइसेंस कार्यालय',
  place: 'काल्पनिक नगर', court: 'काल्पनिक उच्च न्यायालय', bench: 'काल्पनिक पीठ', caseNumber: 'काल्पनिक वाद 7 सन 2099',
  licence: 'काल्पनिक लाइसेंस 41 सन 2098', dateOne: '2 जनवरी 2099', dateTwo: '2 मई 2099',
  sectionText: {
    synopsis: 'यह प्रार्थनापत्र 2 मई 2099 के काल्पनिक आदेश को रद्द करने के लिए है।',
    facts: 'ज़ोरवन क्विलफ़ेदर के पास 2098 की काल्पनिक बीज लाइसेंस है।',
    grounds: 'काल्पनिक आदेश बिना कारण सुनाए पारित किया गया।',
    prayer: '2 मई 2099 का काल्पनिक आदेश रद्द किया जाए।',
    affidavit: 'मैं कहता हूँ कि ऊपर के तथ्य मेरी जानकारी में सही हैं।',
    verification: 'काल्पनिक नगर में 1 जून 2099 को सत्यापित।',
    stay_application: 'इस फाइल के निर्णय तक काल्पनिक आदेश पर रोक लगाई जाए।',
    stay_affidavit: 'मैं कहता हूँ कि आदेश लागू रहने तक काल्पनिक दुकान बंद है।',
    list_of_dates: 'काल्पनिक आदेश 2 मई 2099 को पारित हुआ।',
    chron_two: 'कार्यालय ने एक काल्पनिक आदेश पारित किया।',
    cause_title: 'संविधान के अनुच्छेद 226 के अंतर्गत प्रार्थनापत्र।',
  },
  facts: ['4 अप्रैल 2099 को ज़ोरवन क्विलफ़ेदर की काल्पनिक दुकान का निरीक्षण हुआ।',
    '11 अप्रैल 2099 को काल्पनिक कारण बताओ नोटिस दिया गया।'],
}

const textFor = (texts: SampleText, key: SectionId): string =>
  texts.sectionText[key] ?? 'This made-up section holds a made-up line of the file.'

// One party for each side of the document type, in the order the definition names them, plus a deponent.
function partiesFor(definition: DocTypeDefinition, texts: SampleText): MatterBodyV1['parties'] {
  const out: MatterBodyV1['parties'] = []
  const names = [texts.name, texts.assistant, texts.officer]
  let at = 0
  for (const side of definition.parties) {
    const name = side.role === 'respondent' ? texts.officer : (names[at % names.length] ?? texts.name)
    at += 1
    out.push({ id: `party-${at}`, role: side.role, order: out.filter((p) => p.role === side.role).length + 1,
      name, aliases: [], description: `Made-up ${side.label.toLowerCase()}` })
  }
  if (!out.some((party) => party.role === 'deponent')) {
    out.push({ id: `party-${out.length + 1}`, role: 'deponent', order: 1, name: texts.name, aliases: [],
      description: 'Made-up deponent', age: '41', parentage: 'Made-up parent', address: 'Made-up address' })
  }
  return out
}

/** The invented matter one document type is drafted from, in one language. */
export function makeMatter(definition: DocTypeDefinition, language: SampleLang): MatterBodyV1 {
  const texts = language === 'hi' ? HINDI : ENGLISH
  const sections: Partial<Record<SectionId, SectionDraft>> = {}
  const dateValues: Record<string, string> = {}
  for (const field of definition.dateFields) dateValues[field.key] = '2099-05-02'
  for (const section of definition.sections) {
    if (section.source !== 'model') continue
    sections[section.key] = {
      sectionId: section.key, status: 'approved', currentRev: 1, staleBecause: null,
      revisions: [{
        rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: `${section.key}-p1`, text: textFor(texts, section.key), factIds: ['fact-1'],
          basis: section.sworn ? 'personal_knowledge' : null }],
      }],
    }
  }
  return {
    kind: 'matter', version: 1, entryMode: 'full_form',
    templateId: DEFAULT_COURT_TEMPLATE_ID,
    impugnedOrder: { text: 'A made-up order stopping a made-up seed licence.', date: '2099-05-02',
      authority: texts.office, reference: 'Made-up order 8' },
    bareFacts: `${texts.name} runs a made-up seed shop.`,
    reliefSought: 'Set aside the made-up order.',
    stay: { sought: true, interimRelief: 'Stay the made-up order until this file is decided.' },
    parties: partiesFor(definition, texts),
    facts: [
      { id: 'fact-1', text: texts.facts[0] ?? texts.facts.join(' '), source: 'bare_facts', status: 'confirmed',
        quote: null, createdAt: NOW },
      { id: 'fact-2', text: texts.facts[1] ?? texts.facts.join(' '), source: 'advocate', status: 'confirmed',
        quote: null, createdAt: NOW },
    ],
    chronology: [
      { id: 'chron-1', date: '2099-01-02', dateText: texts.dateOne, event: textFor(texts, 'list_of_dates'),
        factIds: ['fact-1'], annexureId: null, quote: null, status: 'confirmed' },
      { id: 'chron-2', date: '2099-05-02', dateText: texts.dateTwo, event: textFor(texts, 'chron_two'),
        factIds: ['fact-2'], annexureId: 'annexure-2', quote: null, status: 'confirmed' },
    ],
    annexures: [
      { id: 'annexure-1', label: 'Annexure No. 1', description: 'Made-up licence 41 of 2098', date: '2098-06-01',
        attached: true, scanned: false },
      { id: 'annexure-2', label: 'Annexure No. 2', description: 'Made-up order of 2 May 2099', date: '2099-05-02',
        attached: true, scanned: false },
    ],
    interview: [
      { key: 'territorial_jurisdiction', answer: 'The made-up office sits in the made-up district.',
        notApplicable: false, answeredAt: NOW },
      { key: 'maintainability_alternative_remedy', answer: 'No other made-up remedy is open.',
        notApplicable: false, answeredAt: NOW },
    ],
    sections,
    questions: [],
    earlierProceedingRefs: [],
    authorities: [],
    confirmations: [],
    docTypeId: definition.id,
    dateValues,
    draftLanguage: language,
    draftNumerals: 'latin',
    caseDetails: {
      court: texts.court, bench: texts.bench, caseNumber: texts.caseNumber, advocateName: 'Made-up Advocate',
      advocateEnrolment: 'Made-up enrolment 41', counselFor: 'Petitioners', deponent: texts.name,
      place: texts.place, date: FILE_DATE, earlierPetition: 'none_filed',
    },
  }
}

/** The shipped template, parsed. A template that does not parse stops the run: nothing is invented in its place. */
export function loadTemplate(): CourtTemplateV1 {
  const catalogue = loadCatalogue(COURT_TEMPLATE_DATA)
  const resolved = resolveTemplate(DEFAULT_COURT_TEMPLATE_ID, catalogue, DEFAULT_COURT_TEMPLATE_ID)
  if (resolved === null) throw new Error('wordcheck: the shipped court template does not parse')
  return resolved.template
}

/** The complex-script font a Hindi draft is set in, so the check knows to look for it. */
export function hindiFonts(): string[] {
  const parsed = parseLanguageSettings(HINDI_SETTINGS_DATA)
  return parsed.ok ? [parsed.settings.complexScriptFont] : []
}

/** One sample: the .docx bytes and what the file should look like. */
export interface Sample { file: string; bytes: Uint8Array; expect: ExpectDoc; warnings: number }

export function buildSample(definition: DocTypeDefinition, pageSet: PageSetSpec, language: SampleLang,
  base: CourtTemplateV1): Sample {
  const applied = applyPageValues(base, pageSet.values, pageSet.paperSize)
  const template = applied.template
  const matter = makeMatter(definition, language)
  // The paragraph numbers the screen and the file both read: the app's own labels, for every type of document.
  const labels = paragraphLabels(matter, definition.id, template.numbering)
  const details = matter.caseDetails ?? {}
  let ids = 0
  const built = buildCaseDocument({
    matter, document: definition.id, template, usedFallback: false, unconfirmed: [],
    paperSize: applied.paperSize, title: `${definition.title} sample`, labels,
    values: {
      advocateName: details.advocateName ?? null, advocateEnrolment: details.advocateEnrolment ?? null,
      place: details.place ?? null, date: details.date ?? null, caseNumber: details.caseNumber ?? null,
      deponent: details.deponent ?? null,
    },
    now: NOW,
    newId: () => { ids += 1; return `sample-${String(ids)}` },
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })

  const doc = cutIntoPages(built, template)
  const parts = buildDocxParts(doc, template, languageSettingsFor(matter))
  const bytes = writeDocx(parts, { zip: writeZipStore })
  const file = sampleFile(definition.id, pageSet.id, language)
  return {
    file, bytes,
    warnings: doc.warnings.length,
    expect: expectFor(doc, template, {
      file, documentType: definition.id, pageSet: pageSet.id, language,
      extraFonts: language === 'hi' ? hindiFonts() : [],
    }),
  }
}

/** Every sample, in a fixed order. */
export function buildAll(base: CourtTemplateV1): Sample[] {
  const out: Sample[] = []
  for (const definition of ALL_DEFINITIONS) {
    for (const pageSet of PAGE_SETS) {
      for (const language of LANGUAGES) out.push(buildSample(definition, pageSet, language, base))
    }
  }
  return out
}

/** Write every sample and expect.json into `outDir`, reporting each file as it is written. */
export function makeSamples(outDir: string, report: (line: string) => void = () => undefined): ExpectFile {
  const base = loadTemplate()
  const samples = buildAll(base)
  mkdirSync(outDir, { recursive: true })
  for (const sample of samples) {
    writeFileSync(join(outDir, sample.file), sample.bytes)
    report(`make-samples: ${sample.file} (${String(sample.bytes.length)} bytes)`)
  }
  const file: ExpectFile = {
    kind: EXPECT_KIND, version: EXPECT_VERSION, generatedAt: new Date().toISOString(),
    template: { id: base.id, revision: base.revision },
    documents: samples.map((sample) => sample.expect),
  }
  writeFileSync(join(outDir, 'expect.json'), `${JSON.stringify(file, null, 1)}\n`)
  report(`make-samples: ${String(samples.length)} files, and expect.json`)
  return file
}
