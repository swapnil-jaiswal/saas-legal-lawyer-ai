// A notice prints its own opening and closing: the way it is sent, its date, the addressee block, the subject line,
// Sir/Madam, the fixed opening sentence and the signature block at the end. Invented names and data only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import { exportGate } from './exportGate'
import { notesBeforeDownload } from './notesBeforeDownload'
import { emptyMatter } from './matterOps'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { MatterBodyV1, Party, Paragraph, SectionDraft } from './matter'

const AT = '2030-01-10T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: null })
const sec = (sectionId: string, texts: string[]): SectionDraft => ({
  sectionId: sectionId as SectionDraft['sectionId'], status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs: texts.map((text, at) => para(`${sectionId}-${String(at + 1)}`, text)),
    instruction: null, model: null, promptVersion: null }],
})
const party = (id: string, role: Party['role'], order: number, name: string, extra: Partial<Party> = {}): Party =>
  ({ id, role, order, name, aliases: [], description: '', ...extra })
const make = (id: string, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: id,
  parties: [
    party('s1', 'petitioner', 1, 'Zorvan Quillfeather', { parentage: 'son of Shri Arvind Quillfeather', address: '14 Mall Road, Invented Town' }),
    party('a1', 'respondent', 2, 'Mirel Tandakar', { parentage: 'wife of Shri Dev Tandakar', address: '22 Station Road, Invented Town' }),
  ],
  dateValues: { notice_date: '2026-11-10' },
  docAnswers: { filed_under: 'Section 138 of the Negotiable Instruments Act' },
  caseDetails: { advocateName: 'A. Counsel', advocateEnrolment: 'UP/12345/2020', place: 'Lucknow', date: '2026-12-23' },
  sections: {
    notice_subject: sec('notice_subject', ['Payment of the cheque amount.']),
    notice_body: sec('notice_body', ['The cheque was issued for an invented debt.', 'Pay within fifteen days.']),
  } as MatterBodyV1['sections'], ...over,
})
const build = (m: MatterBodyV1, document = 'notice_ni_138'): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented',
    labels: new Map(), values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    now: AT, newId: () => `id-${String(++n)}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const textOf = (b: DocBlock): string => b.kind === 'heading' || b.kind === 'paragraph' ? b.runs.map((r) => r.text).join('') : ''
const lines = (doc: CaseDocument): string[] => doc.sections.flatMap((s) => s.blocks).map(textOf).filter((x) => x !== '')

describe('notice opening and closing', () => {
  it.each(['notice_ni_138', 'notice_tpa_106'])('%s prints date, To, addressee, subject, Sir/Madam, opening and signature', (id) => {
    const out = lines(build(make(id, { docAnswers: { filed_under: 'Section 106 of the Transfer of Property Act', notice_mode: 'Registered post' } }), id))
    const joined = out.join('\n')
    expect(joined).toContain('Sent by: Registered post')
    expect(joined).toContain('Dated: 10 November 2026')
    expect(joined).toContain('To,')
    expect(joined).toContain('Mirel Tandakar')
    expect(joined).toContain('wife of Shri Dev Tandakar')
    expect(joined).toContain('22 Station Road, Invented Town')
    expect(joined).toContain('Subject: Payment of the cheque amount.')
    expect(joined).toContain('Sir/Madam,')
    expect(joined).toContain('Under instructions from and on behalf of my client, Zorvan Quillfeather, son of Shri Arvind Quillfeather, 14 Mall Road, Invented Town, I hereby serve upon you the following notice:')
    expect(joined).toContain('Advocate for the Sender')
  })

  it('numbers two addressees 1. and 2.', () => {
    const m = make('notice_ni_138', { parties: [
      party('s1', 'petitioner', 1, 'Zorvan Quillfeather'),
      party('a1', 'respondent', 2, 'Mirel Tandakar', { address: 'First address' }),
      party('a2', 'respondent', 3, 'Ottoline Varncliffe', { address: 'Second address' }),
    ] })
    const out = lines(build(m)).join('\n')
    expect(out).toContain('1. Mirel Tandakar')
    expect(out).toContain('2. Ottoline Varncliffe')
  })

  it('uses the sender signature block when no advocate is given', () => {
    const m = make('notice_ni_138', { caseDetails: { place: 'Lucknow' } })
    const out = lines(build(m)).join('\n')
    expect(out).toContain('I, Zorvan Quillfeather, son of Shri Arvind Quillfeather, 14 Mall Road, Invented Town, hereby serve upon you the following notice:')
    expect(out).not.toContain('Advocate for the Sender')
    expect(out).toContain('Zorvan Quillfeather')
  })

  it('prints a fill-in address and warns when the addressee address is missing', () => {
    const m = make('notice_ni_138', { parties: [
      party('s1', 'petitioner', 1, 'Zorvan Quillfeather', { address: 'Sender address' }),
      party('a1', 'respondent', 2, 'Mirel Tandakar', { parentage: 'wife of Shri Dev Tandakar' }),
    ] })
    const doc = build(m)
    const out = lines(doc).join('\n')
    expect(out).toContain('Address: ________')
    expect(doc.warnings.some((w) => w.code === 'placeholder_missing')).toBe(true)
  })

  it.each(['en', 'hi'] as const)('warns and notes missing sender and addressee addresses before download (%s)', (lang) => {
    const m = make('notice_ni_138', { draftLanguage: lang, parties: [
      party('s1', 'petitioner', 1, 'Zorvan Quillfeather'),
      party('a1', 'respondent', 2, 'Mirel Tandakar'),
    ] })
    const gate = exportGate({ matter: m, documentId: 'notice_ni_138', template: tpl(), unconfirmed: [],
      citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
      importPending: false, defects: [] } as never)
    expect(gate.blockedBy).not.toContain('details_missing')
    expect(gate.items.find((one) => one.id === 'details_missing')).toMatchObject({
      status: 'warn', detail: expect.arrayContaining(['sender address', 'addressee address']),
    })
    const notes = notesBeforeDownload({ matter: m, document: 'notice_ni_138', template: tpl(), left: [] })
    expect(notes.filter((one) => one.kind === 'party_address')).toHaveLength(2)
  })

  it.each(['en', 'hi'] as const)('prints one Dated line and no Date line at the foot even when a case date is held (%s)', (lang) => {
    const m = make('notice_ni_138', { draftLanguage: lang,
      caseDetails: { advocateName: 'A. Counsel', advocateEnrolment: 'UP/12345/2020', place: 'Lucknow', date: '2026-11-10' } })
    const out = lines(build(m)).map((line) => line.trim())
    expect(out.filter((line) => /^(?:Dated|दिनांक)\s*:/.test(line))).toEqual([lang === 'hi' ? 'दिनांक: 10 नवंबर 2026' : 'Dated: 10 November 2026'])
    expect(out.some((line) => /^Date\s*:/.test(line))).toBe(false)
  })

  it('uses the notice_address answer on the section 106 notice when the register has no address', () => {
    const m = make('notice_tpa_106', {
      parties: [party('s1', 'petitioner', 1, 'Zorvan Quillfeather', { address: 'Sender address' }),
        party('a1', 'respondent', 2, 'Mirel Tandakar')],
      docAnswers: { filed_under: 'Section 106', notice_address: 'The scheduled shop, Invented Bazaar' },
    })
    expect(lines(build(m, 'notice_tpa_106')).join('\n')).toContain('The scheduled shop, Invented Bazaar')
  })

  it('blocks the download when the sender or addressee name is missing', () => {
    for (const parties of [
      [party('s1', 'petitioner', 1, ''), party('a1', 'respondent', 2, 'Mirel Tandakar')],
      [party('s1', 'petitioner', 1, 'Zorvan Quillfeather'), party('a1', 'respondent', 2, '')],
    ]) {
      const m = make('notice_ni_138', { parties })
      const gate = exportGate({ matter: m, documentId: 'notice_ni_138', template: tpl(), unconfirmed: [],
        citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
        importPending: false, defects: [] } as never)
      expect(gate.blockedBy).toContain('details_missing')
    }
  })

  it('does not print the part twice when an old draft already begins with To, or Under instructions', () => {
    const toDraft = make('notice_ni_138', { sections: {
      notice_subject: sec('notice_subject', ['Subject words.']),
      notice_body: sec('notice_body', ['To, Mirel Tandakar, 22 Station Road. Take notice that the cheque fell due.']),
    } as MatterBodyV1['sections'] })
    const toOut = lines(build(toDraft)).join('\n')
    expect((toOut.match(/(^|\n)To,/g) ?? []).length).toBe(1)
    const openDraft = make('notice_ni_138', { sections: {
      notice_subject: sec('notice_subject', ['Subject words.']),
      notice_body: sec('notice_body', ['Under instructions from and on behalf of my client, I serve the notice.']),
    } as MatterBodyV1['sections'] })
    const openOut = lines(build(openDraft)).join('\n')
    expect(openOut).not.toContain('I hereby serve upon you the following notice:')
  })


  it('prints one salutation and one opening sentence on old drafts in Hindi and English', () => {
    const count = (text: string, needle: string) => text.split(needle).length - 1;
    const hindi = make('notice_ni_138', {
      draftLanguage: 'hi',
      sections: {
        notice_subject: sec('notice_subject', ['Subject words.']),
        notice_body: sec('notice_body', ['मेरे मुवक्किल Zorvan Quillfeather के निर्देशों से और उनकी ओर से, मैं आपको निम्नलिखित सूचना की सेवा देता हूँ: The cheque bounced.']),
      } as MatterBodyV1['sections'],
    });
    const hindiOut = lines(build(hindi)).join('\n');
    expect(count(hindiOut, 'मेरे मुवक्किल')).toBe(1);
    expect(count(hindiOut, 'महोदय/महोदया,')).toBe(1);
    const sender = make('notice_ni_138', {
      caseDetails: { place: 'Lucknow' },
      sections: {
        notice_subject: sec('notice_subject', ['Subject words.']),
        notice_body: sec('notice_body', ['I, Zorvan Quillfeather, hereby serve upon you the following notice: The cheque bounced.']),
      } as MatterBodyV1['sections'],
    });
    const senderOut = lines(build(sender)).join('\n');
    expect(count(senderOut, 'hereby serve upon you the following notice')).toBe(1);
    expect(count(senderOut, 'Sir/Madam,')).toBe(1);
    const salutation = make('notice_ni_138', {
      sections: {
        notice_subject: sec('notice_subject', ['Subject words.']),
        notice_body: sec('notice_body', ['Sir/Madam,',
          'Under instructions from and on behalf of my client, Zorvan Quillfeather, I hereby serve upon you the following notice:']),
      } as MatterBodyV1['sections'],
    });
    const salutationOut = lines(build(salutation)).join('\n');
    expect(count(salutationOut, 'Sir/Madam,')).toBe(1);
    expect(count(salutationOut, 'Under instructions')).toBe(1);
  });

  it('keeps the addressee block when the body sentence starts with To', () => {
    const m = make('notice_ni_138', {
      sections: {
        notice_subject: sec('notice_subject', ['Subject words.']),
        notice_body: sec('notice_body', ['To recover the amount of the cheque, this notice is served.']),
      } as MatterBodyV1['sections'],
    });
    const out = lines(build(m)).join('\n');
    expect(out).toContain('To,');
    expect(out).toContain('Mirel Tandakar');
    expect(out).toContain('wife of Shri Dev Tandakar');
    expect(out).toContain('22 Station Road, Invented Town');
  });

  it('prints the notice date in the draft numeral script', () => {
    const m = make('notice_ni_138', { draftLanguage: 'hi', draftNumerals: 'devanagari' });
    expect(lines(build(m)).join('\n')).toContain('दिनांक: १० नवंबर २०२६');
  });

  it('prints the fixed opening when the subject section has no revision', () => {
    const m = make('notice_ni_138', {
      sections: {
        notice_body: sec('notice_body', ['The cheque bounced.']),
      } as MatterBodyV1['sections'],
    });
    const out = lines(build(m)).join('\n');
    expect(out).toContain('Dated: 10 November 2026');
    expect(out).toContain('To,');
    expect(out).toContain('Sir/Madam,');
    expect(out).toContain('Under instructions from and on behalf of my client');
  });

  it('prints every sender in the opening and closing', () => {
    const m = make('notice_ni_138', { parties: [
      party('s1', 'petitioner', 1, 'Zorvan Quillfeather', { address: 'Addr 1' }),
      party('s2', 'petitioner', 2, 'Second Sender', { address: 'Addr 2' }),
      party('a1', 'respondent', 2, 'Mirel Tandakar', { parentage: 'wife of Shri Dev Tandakar', address: '22 Station Road, Invented Town' }),
    ] });
    const out = lines(build(m)).join('\n');
    expect(out).toContain('Second Sender');
    expect(out).toContain('Addr 2');
  });

  it('prints Hindi lines on a Hindi draft', () => {
    const m = make('notice_ni_138', { draftLanguage: 'hi' })
    const out = lines(build(m)).join('\n')
    expect(out).toContain('प्रति,')
    expect(out).toContain('महोदय/महोदया,')
    expect(out).toContain('दिनांक:')
    expect(out).toMatch(/[\u0900-\u097F]/)
  })

  it('prints the Hindi opening with and without an advocate, for one and two senders', () => {
    const single = 'Zorvan Quillfeather, son of Shri Arvind Quillfeather, 14 Mall Road, Invented Town'
    const hiOne = lines(build(make('notice_ni_138', { draftLanguage: 'hi' }))).join('\n')
    expect(hiOne).toContain(`मेरे मुवक्किल ${single} के निर्देशानुसार और उनकी ओर से आपको निम्नलिखित नोटिस दिया जाता है:`)
    expect(hiOne).not.toContain('सूचना की सेवा')
    const hiNoAdv = lines(build(make('notice_ni_138', { draftLanguage: 'hi', caseDetails: { place: 'Lucknow' } }))).join('\n')
    expect(hiNoAdv).toContain(`मेरी (${single}) ओर से आपको निम्नलिखित नोटिस दिया जाता है:`)
    const two = [
      party('s1', 'petitioner', 1, 'Zorvan Quillfeather', { address: 'Addr 1' }),
      party('s2', 'petitioner', 2, 'Second Sender', { address: 'Addr 2' }),
      party('a1', 'respondent', 2, 'Mirel Tandakar', { address: '22 Station Road, Invented Town' }),
    ]
    const both = 'Zorvan Quillfeather, Addr 1; Second Sender, Addr 2'
    const hiTwo = lines(build(make('notice_ni_138', { draftLanguage: 'hi', parties: two }))).join('\n')
    expect(hiTwo).toContain(`मेरे मुवक्किलों ${both} के निर्देशानुसार और उनकी ओर से आपको निम्नलिखित नोटिस दिया जाता है:`)
    const hiTwoNoAdv = lines(build(make('notice_ni_138', { draftLanguage: 'hi', parties: two, caseDetails: { place: 'Lucknow' } }))).join('\n')
    expect(hiTwoNoAdv).toContain(`हमारी (${both}) ओर से आपको निम्नलिखित नोटिस दिया जाता है:`)
    const one = 'Zorvan Quillfeather, son of Shri Arvind Quillfeather, 14 Mall Road, Invented Town'
    const enTwo = lines(build(make('notice_ni_138', { parties: two }))).join('\n')
    expect(enTwo).toContain(`Under instructions from and on behalf of my clients, ${both}, I hereby serve upon you the following notice:`)
    const enTwoNoAdv = lines(build(make('notice_ni_138', { parties: two, caseDetails: { place: 'Lucknow' } }))).join('\n')
    expect(enTwoNoAdv).toContain(`We, ${both}, hereby serve upon you the following notice:`)
    const enOne = lines(build(make('notice_ni_138'))).join('\n')
    expect(enOne).toContain(`Under instructions from and on behalf of my client, ${one}, I hereby serve upon you the following notice:`)
  })

  it('does not print a second opening when an old draft body holds the new or the old Hindi opening', () => {
    const count = (text: string, needle: string) => text.split(needle).length - 1;
    const draft = (body: string, over: Partial<MatterBodyV1> = {}) => lines(build(make('notice_ni_138', {
      draftLanguage: 'hi', ...over,
      sections: {
        notice_subject: sec('notice_subject', ['Subject words.']),
        notice_body: sec('notice_body', [body]),
      } as MatterBodyV1['sections'],
    }))).join('\n');
    const who = 'Zorvan Quillfeather, son of Shri Arvind Quillfeather, 14 Mall Road, Invented Town';
    const newAdv = draft(`मेरे मुवक्किल ${who} के निर्देशानुसार और उनकी ओर से आपको निम्नलिखित नोटिस दिया जाता है: The cheque bounced.`);
    expect(count(newAdv, 'नोटिस दिया जाता है')).toBe(1);
    expect(count(newAdv, 'मेरे मुवक्किल')).toBe(1);
    const newNoAdv = draft(`मेरी (${who}) ओर से आपको निम्नलिखित नोटिस दिया जाता है: The cheque bounced.`, { caseDetails: { place: 'Lucknow' } });
    expect(count(newNoAdv, 'नोटिस दिया जाता है')).toBe(1);
    expect(count(newNoAdv, 'मेरी (')).toBe(1);
    const old = draft(`मेरे मुवक्किल ${who} के निर्देशों से और उनकी ओर से, मैं आपको निम्नलिखित सूचना की सेवा देता हूँ: The cheque bounced.`);
    expect(count(old, 'सेवा देता हूँ')).toBe(1);
    expect(count(old, 'नोटिस दिया जाता है')).toBe(0);
  })
})
