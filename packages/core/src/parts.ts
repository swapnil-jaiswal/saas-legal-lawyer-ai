// Stage 4: render one standard part from the template's own wording plus the matter data. Pure: no I/O, no clock, no
// DOM; every block id comes from the caller's newId. No wording lives here: each heading, line, label and column label
// is read from CourtTemplateV1, each value from the matter's case details, the part values or the party register. A
// value the advocate did not fill in prints as a run of underscores, so the file is signed and completed by hand; no
// {{placeholder}} ever reaches the file. A token the values map does not know at all is reported once as
// placeholder_missing and printed as the same blank, never as matter text.
import type { BuildPartFn } from './signatures45';
import type { DocTypeDefinition } from './doctype';
import type { BlockAlign, BlockSpec, CourtTemplateV1, EmphasisUse } from './courtFormat';
import type { CaseDetails, DocumentId } from './matter';
import type { DocBlock, DocParagraph, DocRun, DocTable, ExportWarning } from './document';
import type { InterviewKey, MatterBodyV1, Party, PartyRole } from './matter';
import type { PartContext, PartValues } from './export';
import { deponentEntry, deponentOnRegister, deponentOnRegisterFor, earlierPetitionAnswerPrinted, earlierPetitionInForce, earlierPetitionStatement, otherPartyDeponentIsAdded } from './filingChoices';
import { formatPaperDate, labelsByCount, paperChoicesOf } from './paperChoices';
import { caseNumberFor } from './caseNumber';
import { draftNumerals } from './draftLanguage';
import { realParties } from './hiddenWords';
import { hasDraftText, hasVisibleText } from './visibleText';
import { hindiHeading, hindiPartyLabel, hindiRoleLabel, printLanguageOf, sameEnglishLabel } from './hindiPrint';
import { hindiFixedLine } from './hindiFixedLines';
import { translate } from './i18n';
import { ALL_DEFINITIONS } from './doctypes';
import { noticeClosingBlocks } from './noticeParties';
import { isNewPaperLayout } from './paperLayout';
import { dropsBenchLine } from './benchLine';

// A line that holds nothing but a party list prints the parties, in register order: {{parties}} is both sides, the two
// others one side.
const LIST_LINE = /^\{\{\s*(parties|petitioners|respondents)\s*\}\}$/;
// The number the data's pattern carries for the place of a party's number: the first, second, third party of a side.
const PARTY_NUMBER = /\{n\}/g;
// A template placeholder, with or without spaces inside the braces: the builder and the printed-text checks read
// one rule, so "{{ court }}" and "{{court}}" print and check alike.
const PLACEHOLDER = /\{\{\s*([^{}]*?)\s*\}\}/g;
// Set between two names that share one line. Punctuation only, no wording.
const LIST_SEPARATOR = '; ';
// The stay title's line already names the application, so the same label typed into the number box is dropped there.
// Only a whole stay/application label is dropped: a bare prefix stays on a number that is not that label. New drafts
// also drop the short C.M. / CMA forms and the other application labels; an old draft keeps the 50aecd18 reading.
const STAY_LABEL = /^\s*(?:(?:civil\s+misc\.?|c\.?\s*m\.?)\s+(?:stay\s+)?applications?|c\.?\s*m\.?\s*a\.?|stay\s+applications?)(?:\s+(?:nos?\b\.?|number\b))?(?=\s|$|\d)\s*/i;
const OLD_STAY_LABEL = /^\s*(?:civil\s+misc\.?\s+)?stay\s+applications?(?:\s+(?:nos?\.?|number))?(?![a-z])\.?\s*/i;
// The plural the label of a side carries in brackets at its end: 'Petitioner(s)' in English, 'याचिकाकर्ता(गण)' in
// Hindi. One party prints the stem, more than one the stem and the bracket's own letters, so neither language needs a
// second wording and no word is invented here.
const PLURAL_MARK = /\(([^)]*)\)\s*$/;
/** The label of a side for the number of parties on it. A label with no bracket prints as it stands. */
export const partyLabel = (label: string, count: number): string => {
  const found = PLURAL_MARK.exec(label);
  if (found === null) return label;
  const stem = label.slice(0, found.index).replace(/\s+$/, '');
  if (count === 1) return stem;
  const plural = found[1] ?? '';
  if (plural === 's' || plural === 'ies') {
    return /[^aeiou]y$/i.test(stem) ? `${stem.slice(0, -1)}ies` : `${stem}${plural}`;
  }
  return `${stem}${plural}`;
};
// What an empty detail prints as: a blank the advocate fills in by hand. A run of underscores, never a token.
export const BLANK_DETAIL = '__________';

// A register row that names more than one party: "and others", "& Ors.", "and another", "A and B", "व अन्य",
// "एवं अन्य". A firm or a ministry whose own name carries "and" ("Quill and Sons", "Ministry of ...") is one party.
const NAMES_SEVERAL = /(?:\b(?:and\s+(?:others?|another)|and\s+ors?\.?)|&\s*ors?\.?)\s*$/iu;
const NAMES_SEVERAL_HINDI = /(?:^|\s)(?:व|एवं)\s*अन्य\s*$/u;
const FIRM_OR_BODY = /\b(?:Sons|Brothers|Bros?\.?|Co\.?|Company|Pvt\.?|Private|Ltd\.?|Limited|LLP|Associates|Enterprises|Industries|Traders|Agencies|Agency)\b/i;
const BODY_HEAD = /^(?:Ministry|Department|Government|State|Union|Board|Council|Commission|Corporation|Bank|University|Institute)\b/i;
const countInRow = (name: string): number => {
  const text = name.trim();
  if (!hasVisibleText(name)) return 0;
  if (NAMES_SEVERAL.test(text) || NAMES_SEVERAL_HINDI.test(text)) return 2;
  const joined = /\s+and\s+/i.exec(text);
  if (joined === null || BODY_HEAD.test(text) || FIRM_OR_BODY.test(text)) return 1;
  const left = text.slice(0, joined.index).trim();
  const right = text.slice(joined.index + joined[0].length).trim();
  return /^\p{Lu}/u.test(left) && /^\p{Lu}/u.test(right) ? 2 : 1;
};

// Decided: the evidence affidavit always prints its heading; a bench line prints in every paper only when the bench
// is filled in AND the court is a High Court or a tribunal with benches. No exception for old drafts: a bench line
// follows the same rule whatever the draft's age. The evidence affidavit's heading is the definition's own title
// (titleHeadingPrintsFor, docAnswers.ts), printed every time for that type.
// The standalone bench line rule is shared with the gate (benchLine.ts): one rule, never a second copy.

// A line that already says the words around a detail ("aged about {{deponent_age}} years") must not say them twice
// when the advocate typed them into the detail too. The words are dropped from the value only where the line holds them.
const SAID_BY_LINE: Readonly<Record<string, { before?: RegExp; after?: RegExp; drop: RegExp }>> = {
  deponent_age: { after: /^\s*years\b/i, drop: /[\s-]*(?:years?(?:\s+old)?|yrs?|वर्ष|साल)[\s.,]*$/iu },
  deponent_address: { before: /resident of\s*$/i, drop: /^\s*(?:resident\s+of\b|r\s*\/\s*o\b\.?|निवासी(?=[\s,:-]))[\s,:-]*/iu },
};
const unrepeated = (name: string, value: string, before: string, after: string): string => {
  const rule = SAID_BY_LINE[name];
  if (rule === undefined || rule.before?.test(before) === false || rule.after?.test(after) === false) return value;
  return value.replace(rule.drop, '');
};

// One pass only: a filled value is never expanded again. A token with no value in the map at all is reported once and
// printed as the blank, so the file never shows a {{placeholder}}.
function fillLine(line: string, values: Readonly<Record<string, string | null>>, missing: string[]): string {
  return line.replace(PLACEHOLDER, (token: string, name: string, at: number) => {
    const value = values[name];
    if (typeof value !== 'string') {
      if (!missing.includes(token)) missing.push(token);
      return BLANK_DETAIL;
    }
    const said = hasVisibleText(value) ? unrepeated(name, value, line.slice(0, at), line.slice(at + token.length)) : value;
    return hasVisibleText(said) ? said : BLANK_DETAIL;
  });
}

const byRegisterOrder = (a: Party, b: Party): number => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

interface Register { petitioners: Party[]; respondents: Party[]; proforma: Party[]; otherPerson: Party[] }

// The party register in register order, without the hidden words: a hidden word is no party and is never printed.
// filter and slice copy, so the matter is never sorted in place.
function registerOrder(m: MatterBodyV1): Register {
  // A party whose role is not chosen yet holds only a placeholder role: it is no party of it and is never printed.
  const real = realParties(m.parties).filter((p) => p.roleChosen !== false)
  const of = (role: PartyRole): Party[] => real.filter((p) => p.role === role).slice().sort(byRegisterOrder);
  // On the impleadment application a person to be added recorded with the deponent role is still the added side
  // only when that party is the person the answer names and no other_person row is recorded.
  const deponentIsAdded = m.docTypeId === 'other_party_application' && otherPartyDeponentIsAdded(m);
  const otherPerson = m.docTypeId === 'other_party_application'
    ? real.filter((p) => p.role === 'other_person' || (p.role === 'deponent' && deponentIsAdded)).slice().sort(byRegisterOrder)
    : of('other_person');
  return { petitioners: of('petitioner'), respondents: of('respondent'), proforma: of('proforma_respondent'),
    otherPerson };
}

const names = (matter: MatterBodyV1, parties: readonly Party[]): string =>
  parties.map((p) => p.name).filter((name) => hasDraftText(matter, name)).join(LIST_SEPARATOR);

/** The particulars the memo of parties prints under a party's name: the address and the description entered. */
const particularsLines = (p: Party): string[] =>
  [p.address, p.description].map((value) => (value ?? '').trim()).filter((value) => value !== '');

/**
 * True when the register holds named parties and not one of them has an address or a description entered. The app
 * says so before the download; the paper prints nothing about it, and every party keeps a blank line to fill in.
 */
export const memoParticularsMissing = (m: MatterBodyV1): boolean => {
  const named = realParties(m.parties).filter((p) => hasDraftText(m, p.name));
  return named.length > 0 && named.every((p) => particularsLines(p).length === 0);
};

// Proforma respondents are printed with the respondents where one list is asked for.
const onTheOtherSide = (r: Register): Party[] => [...r.respondents, ...r.proforma];

// The name the deponent signs under: the typed detail, else the value handed in, else the first party with the role
// 'deponent' in register order, else in a replication (verified by its plaintiff) the first plaintiff, else the blank.
export const printedDeponentFor = (m: MatterBodyV1, v: PartValues, document?: DocumentId): string => {
  const d: CaseDetails = m.caseDetails ?? {};
  if (typeof d.deponent === 'string' && hasVisibleText(d.deponent)) return d.deponent;
  const kept = v.deponent;
  if (typeof kept === 'string' && hasVisibleText(kept)) return kept;
  // An old draft keeps the live rule: only a party with the deponent role fills the name from the register.
  if (!isNewPaperLayout(m)) {
    const registered = deponentOnRegister(m);
    if (registered !== null && hasVisibleText(registered.name)) return registered.name;
    return BLANK_DETAIL;
  }
  const registered = deponentOnRegisterFor(m, ALL_DEFINITIONS.find((one) => one.id === document) ?? null);
  if (registered !== null && hasVisibleText(registered.name)) return registered.name;
  if (document === 'replication') {
    const plaintiff = realParties(m.parties).filter((p) => p.role === 'petitioner' && p.roleChosen !== false
      && hasVisibleText(p.name)).sort(byRegisterOrder)[0];
    if (plaintiff !== undefined && hasVisibleText(plaintiff.name)) return plaintiff.name;
  }
  return BLANK_DETAIL;
};

// The value of every placeholder a template line may hold, taken from the case details the advocate typed. A field
// they left blank, and a detail the part values do not carry either, prints as the blank. The deponent's particulars
// are the register entry of the name the file prints, read through deponentEntry so the parts and the gate agree; a
// value the register does not hold is the blank, never another party's. The party lists are the register itself; a
// list line is printed as a block of its own further down.
function placeholderValues(c: PartContext, r: Register): Record<string, string | null> {
  const v = c.values;
  const d: CaseDetails = c.matter.caseDetails ?? {};
  const or = (typed: string | undefined, kept: string | null | undefined): string => {
    if (typeof typed === 'string' && hasVisibleText(typed)) return typed;
    if (typeof kept === 'string' && hasVisibleText(kept)) return kept;
    return BLANK_DETAIL;
  };
  const deponent = printedDeponentFor(c.matter, v, c.document);
  const entry = deponentEntry(c.matter, deponent);
  const held = (value: string | undefined): string =>
    hasVisibleText(value) ? (value as string) : BLANK_DETAIL;
  const applicationNumber = (): string => {
    const label = isNewPaperLayout(c.matter) ? STAY_LABEL : OLD_STAY_LABEL;
    const typed = or(d.applicationNumber, null).replace(label, '').trim();
    return typed === '' ? BLANK_DETAIL : typed;
  };
  // Both sides in one line, for a line that mentions the parties without being a list line of its own.
  const all = names(c.matter, [...r.petitioners, ...onTheOtherSide(r)]);
  return {
    court: or(d.court, null),
    bench: or(d.bench, null),
    counsel_for: or(d.counselFor, null),
    case_number: or(caseNumberFor(c.matter, c.document) || undefined, v.caseNumber),
    application_number: applicationNumber(),
    advocate_name: or(d.advocateName, v.advocateName),
    advocate_enrolment: or(d.advocateEnrolment, v.advocateEnrolment),
    deponent,
    deponent_age: held(entry?.age),
    deponent_parentage: held(entry?.parentage),
    deponent_address: held(entry?.address),
    place: or(d.place, v.place),
    // The date the app writes itself takes the one form the draft asks for; a date the advocate typed into a sentence
    // is never rewritten. A new draft with no stored style takes the words form, as the paper date line does
    // (buildDocument requiredPaperDate); an old draft keeps the typed date as it stands.
    date: formatPaperDate(or(d.date, v.date),
      paperChoicesOf(c.matter).dateStyle ?? (isNewPaperLayout(c.matter) ? 'dmy_words' : undefined),
      c.matter.draftLanguage, draftNumerals(c.matter)),
    petitioners: names(c.matter, r.petitioners),
    respondents: names(c.matter, onTheOtherSide(r)),
    parties: all,
  };
}

/**
 * The value of every placeholder a template line may hold, for the screen's own preview: the same values the builder
 * fills from the case details and the party register, the blank where nothing is typed yet, read for one document.
 */
export const templateValuesFor = (matter: MatterBodyV1, template: CourtTemplateV1,
  document: DocumentId): Record<string, string | null> => {
  const details = matter.caseDetails ?? {};
  const values: PartValues = {
    advocateName: details.advocateName ?? null,
    advocateEnrolment: details.advocateEnrolment ?? null,
    place: details.place ?? null,
    date: null,
    caseNumber: caseNumberFor(matter, document) || null,
    deponent: details.deponent ?? deponentOnRegister(matter)?.name ?? null,
  };
  return placeholderValues({ matter, template, document, labels: new Map(), values }, registerOrder(matter));
};

/**
 * The stay title's lines as the paper prints them, for the editor's preview above "Change title": every placeholder
 * filled from the draft's own values in one pass, a value not typed yet shown as the blank the paper prints, and the
 * placeholders that could not be filled (a token the title has no value for, or a value still blank) listed once, in
 * the order they appear. No line holds a {{...}} token.
 */
export const stayTitlePreview = (matter: MatterBodyV1, template: CourtTemplateV1, document: DocumentId,
  lines: readonly string[]): { lines: string[]; missing: string[] } => {
  const values = templateValuesFor(matter, template, document);
  const register = registerOrder(matter);
  const missing: string[] = [];
  const out: string[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (line === '') continue;
    const list = LIST_LINE.exec(line);
    if (list !== null) {
      const side = list[1] === 'petitioners' ? register.petitioners
        : list[1] === 'respondents' ? onTheOtherSide(register) : [...register.petitioners, ...onTheOtherSide(register)];
      const named = side.filter((p) => hasVisibleText(p.name));
      if (named.length === 0) {
        const token = `{{${list[1] ?? 'parties'}}}`;
        if (!missing.includes(token)) missing.push(token);
        continue;
      }
      for (const p of named) out.push(p.name.trim());
      continue;
    }
    const text = line.replace(PLACEHOLDER, (token: string, name: string) => {
      const value = values[name];
      if (typeof value !== 'string' || value === BLANK_DETAIL || !hasVisibleText(value)) {
        if (!missing.includes(token)) missing.push(token);
        return BLANK_DETAIL;
      }
      return value;
    });
    if (hasVisibleText(text)) out.push(text);
  }
  return { lines: out, missing };
};

// The capacity a deponent signs in, read only from the signingAs and signingFor fields of the deponent-role party in
// the register. The paper prints the capacity in brackets beside the signature and states the authority in the
// affidavit; an ordinary deponent prints as before.
const CAPACITY_KEY = {
  guardian: 'parties.capacity.guardian',
  next_friend: 'parties.capacity.next_friend',
  attorney: 'parties.capacity.attorney',
} as const;
type SigningCapacity = NonNullable<Party['signingAs']>;
/** The deponent-role parties recorded as signing in a capacity, in register order. */
function deponentSigners(m: MatterBodyV1): Party[] {
  return realParties(m.parties)
    .filter((p) => p.role === 'deponent' && p.signingAs !== undefined)
    .slice().sort(byRegisterOrder);
}
function deponentCapacity(m: MatterBodyV1, printedName: string | null | undefined): { phrase(lang: 'en' | 'hi'): string } | null {
  const signers = deponentSigners(m);
  const entry = signers[0];
  if (signers.length !== 1 || entry === undefined) return null;
  if (typeof printedName !== 'string' || entry.name.trim() !== printedName.trim()) return null;
  const capacity = entry.signingAs as SigningCapacity;
  const word = (lang: 'en' | 'hi'): string => translate(lang, CAPACITY_KEY[capacity]);
  const forName = capacity === 'guardian' || capacity === 'next_friend' ? (entry.signingFor ?? '').trim() : '';
  if (forName === '') return { phrase: (lang) => word(lang) };
  return {
    phrase: (lang) => {
      if (lang === 'hi') {
        if (capacity === 'guardian') return word('hi').replace(' का ', ` ${forName} के `);
        return `${forName} के ${word('hi')}`;
      }
      return capacity === 'next_friend' ? `${word('en')} of ${forName}` : `${word('en')} ${forName}`;
    },
  };
}

/**
 * The capacities a paper cannot place beside the deponent's signature: more than one deponent-role party is recorded as
 * signing in a capacity, so the signature prints DEPONENT and the notes before the download say so once. Empty where
 * no deponent-role party signs in a capacity or exactly one does.
 */
export function unplacedSigningCapacities(m: MatterBodyV1): SigningCapacity[] {
  const signers = deponentSigners(m);
  if (signers.length < 2) return [];
  const out: SigningCapacity[] = [];
  for (const p of signers) {
    if (p.signingAs !== undefined && !out.includes(p.signingAs)) out.push(p.signingAs);
  }
  return out;
}

// The one source of the side word a cause title prints, used by the title printer and by matter.paperSides.
export type SideRole = 'petitioner' | 'respondent' | 'proforma' | 'otherPerson';
export interface SideWordSource {
  definition: DocTypeDefinition | undefined;
  matter: MatterBodyV1;
  template: CourtTemplateV1;
  partyLabels?: PartContext['partyLabels'];
  hindiLines?: boolean;
}
/** Returns the side-label function the cause title prints from: the label for a side before the count bracket. */
export const sideWordLabelOf = (src: SideWordSource): ((role: SideRole) => string) => {
  const m = src.matter;
  const t = src.template;
  const hindiDraft = printLanguageOf(m) === 'hi';
  const register = registerOrder(m);
  const givenLabel = (role: SideRole): string | undefined =>
    role === 'otherPerson' ? undefined : src.partyLabels?.[role];
  const templateSide = (role: SideRole): string => {
    const c = t.causeTitle;
    if (role === 'otherPerson') return '';
    if (c.partyLayout !== undefined) {
      return role === 'petitioner' ? c.partyLayout.petitionerSide
        : role === 'respondent' ? c.partyLayout.respondentSide : c.partyLayout.proformaSide;
    }
    return role === 'petitioner' ? c.petitionerLabel : role === 'respondent' ? c.respondentLabel : c.proformaLabel;
  };
  const englishSide = (role: SideRole): string => {
    const fallback = templateSide(role);
    const given = givenLabel(role);
    if (given === undefined) return fallback;
    return fallback === '' || !sameEnglishLabel(given, fallback) ? given : fallback;
  };
  const namedParties = (parties: readonly Party[]): boolean => parties.some((p) => hasDraftText(m, p.name));
  const presentRoles = ([
    namedParties(register.petitioners) ? 'petitioner' : null,
    namedParties(register.respondents) ? 'respondent' : null,
    namedParties(register.proforma) ? 'proforma' : null,
  ].filter((role) => role !== null)) as ('petitioner' | 'respondent' | 'proforma')[];
  const allRoles: readonly SideRole[] = ['petitioner', 'respondent', 'proforma', 'otherPerson'];
  const typeRoles = allRoles.filter((role) => givenLabel(role) !== undefined);
  const languageRoles = src.partyLabels !== undefined ? typeRoles : presentRoles;
  const hindiSides = new Map<string, string | null>();
  if (hindiDraft) {
    for (const role of languageRoles) {
      const english = englishSide(role);
      const word = english.replace(/^[\s.\u2026]+/, '').replace(/\s*\([^)]*\)\s*$/, '').trim();
      const oldSuitSide = !isNewPaperLayout(m) && /^(?:Plaintiff|Defendant)$/i.test(word);
      hindiSides.set(role, oldSuitSide ? null : hindiPartyLabel(english, src.hindiLines === true));
    }
  }
  const sidesHindi = hindiDraft && languageRoles.length > 0
    && languageRoles.every((role) => (hindiSides.get(role) ?? null) !== null);
  return (role: SideRole): string => {
    if (role === 'otherPerson') {
      const more = register.otherPerson.filter((p) => hasDraftText(m, p.name)).length > 1;
      const word = translate(hindiDraft ? 'hi' : 'en',
        more ? 'doctype.side.other_person_plural' : 'doctype.side.other_person');
      return `\u2026${word}`;
    }
    if (sidesHindi) {
      const held = hindiSides.get(role);
      if (held !== undefined) return held as string;
      return hindiPartyLabel(englishSide(role), src.hindiLines === true) ?? englishSide(role);
    }
    if (hindiDraft && givenLabel(role) !== undefined) return givenLabel(role) as string;
    return englishSide(role);
  };
};

export const buildPart: BuildPartFn = (id, ctx, newId) => {
  const t: CourtTemplateV1 = ctx.template;
  const hindiDraft = printLanguageOf(ctx.matter) === 'hi';
  // The fixed English lines (VERSUS, Place, Date, ...) in the proposed Hindi, only for a Hindi draft whose switch is
  // on through the one function in hindiFixedLines.ts; off, every line is the template's own English.
  const fixed = (line: string, extra: { petitioners?: number } = {}): string =>
    hindiFixedLine(line, { language: hindiDraft ? 'hi' : 'en', hindiLines: ctx.hindiLines, ...extra });
  // The choice of the draft on whether a side's label follows the number of parties. Default: the bracketed label the
  // court format prints today.
  const byCount = labelsByCount(paperChoicesOf(ctx.matter));
  const register = registerOrder(ctx.matter);
  const petitionerCount = register.petitioners.filter((p) => p.name.trim() !== '').length;
  const values = placeholderValues(ctx, register);
  const missing: string[] = [];

  const definition = ALL_DEFINITIONS.find((d) => d.id === ctx.matter.docTypeId);
  const hasOtherPersonSide = definition?.parties.some((side) => side.role === 'other_person') === true;
  const sideLabel = sideWordLabelOf({ definition, matter: ctx.matter, template: t,
    partyLabels: ctx.partyLabels, hindiLines: ctx.hindiLines });
  const givenLabel = (role: SideRole): string | undefined =>
    role === 'otherPerson' ? undefined : ctx.partyLabels?.[role];
  const namedParties = (parties: readonly Party[]): boolean => parties.some((p) => hasDraftText(ctx.matter, p.name));
  // Emphasis is a template permission: a run is bold or italic only where the template allows that use.
  const run = (text: string, use: EmphasisUse | null): DocRun => ({
    text,
    use,
    bold: use !== null && t.emphasis.bold.includes(use),
    italic: use !== null && t.emphasis.italic.includes(use),
  });

  // A part heading is set at the template's heading alignment; the part's own lines at the alignment the template
  // gives that block.
  const heading = (text: string, use: EmphasisUse | null): DocParagraph => ({
    kind: 'heading', id: newId(), label: null, runs: [run(text, use)], align: t.headings.align,
    keepWithNext: true, bookmark: null,
  });
  const paragraph = (text: string, align: BlockAlign, use: EmphasisUse | null = null,
    role?: DocParagraph['role']): DocParagraph => ({
    kind: 'paragraph', id: newId(), label: null, runs: [run(text, use)], align, keepWithNext: false, bookmark: null,
    ...(role === undefined ? {} : { role }),
  });

  // The numbered party block of the cause title, the memo of parties and the stay title: each party of a side on its
  // own line as the data's number + name, the side's label once at the data's side alignment, the data's word between
  // the sides. Proforma respondents follow the respondents and continue their numbers. Numbers count the parties with
  // a name, from 1 within a side, so a party the advocate has not named takes no number and prints nothing. One
  // helper builds it for all three, so they cannot drift. `both` is the whole block; the two others are one side.
  const partyBlock = (which: 'both' | 'petitioners' | 'respondents', particulars = false): DocParagraph[] => {
    const layout = t.causeTitle.partyLayout;
    if (layout === undefined) return [];
    const out: DocParagraph[] = [];
    // Sets one side and, when it printed a party, its label once. Returns the last number used, for the side after it.
    const side = (parties: readonly Party[], rawLabel: string, from: number): number => {
      let n = from;
      for (const p of parties) {
        const name = p.name.trim();
        if (!hasDraftText(ctx.matter, name)) continue;
        n += 1;
        out.push(paragraph(`${layout.number.replace(PARTY_NUMBER, String(n))} ${name}`, layout.partyAlign,
          null, particulars ? 'party' : undefined));
        // The memo of parties prints the particulars the advocate entered under the party's own line. Nothing is
        // printed where nothing was entered: the paper keeps a blank line, never a sentence about the blank.
        if (particulars) {
          for (const line of particularsLines(p)) {
            out.push(paragraph(line, layout.partyAlign, null, 'particulars'));
          }
        }
      }
      // One party is a petitioner, two are petitioners: the label of the side follows the number of parties.
      if (n > from) out.push(paragraph(byCount ? partyLabel(rawLabel, n - from) : rawLabel, layout.sideAlign));
      return n;
    };
    const petitioned = which === 'respondents' ? [] : register.petitioners;
    const answered = which === 'petitioners' ? [] : onTheOtherSide(register);
    const showOtherPerson = which === 'both' && hasOtherPersonSide;
    const other = [...answered, ...(showOtherPerson ? register.otherPerson : [])].filter((p) => hasDraftText(ctx.matter, p.name));
    const label = (role: SideRole): string => sideLabel(role);
    const last = side(petitioned, label('petitioner'), 0);
    if (which === 'both' && last > 0 && other.length > 0 && t.causeTitle.versus.trim() !== '') {
      out.push(paragraph(fixed(t.causeTitle.versus), t.causeTitle.align));
    }
    const lastRespondent = side(which === 'petitioners' ? [] : register.respondents, label('respondent'), 0);
    side(which === 'petitioners' ? [] : register.proforma, label('proforma'), lastRespondent);
    if (showOtherPerson) side(register.otherPerson, label('otherPerson'), 0);
    return out;
  };

  // The paragraphs for one template line: a blank line prints nothing, a party-list line prints the parties, anything
  // else is filled and printed as one line.
  const lineParagraphs = (raw: string, align: BlockAlign, use: EmphasisUse | null = null): DocParagraph[] => {
    const line = raw.trim();
    if (line === '') return [];
    const list = LIST_LINE.exec(line);
    if (list !== null) {
      const which = list[1] === 'parties' ? 'both' : list[1] === 'petitioners' ? 'petitioners' : 'respondents';
      if (t.causeTitle.partyLayout !== undefined) return partyBlock(which);
      // No party layout: the flat list, one name to a paragraph, both sides for {{parties}}.
      const flat = which === 'petitioners' ? register.petitioners : which === 'respondents' ? onTheOtherSide(register)
        : [...register.petitioners, ...onTheOtherSide(register)];
      return flat.filter((p) => hasDraftText(ctx.matter, p.name)).map((p) => paragraph(p.name, align, use));
    }
    const text = fillLine(fixed(raw, { petitioners: petitionerCount }), values, missing);
    return hasVisibleText(text) ? [paragraph(text, align, use)] : [];
  };

  // A cause-title line that is only one detail of the court heading prints as a labelled blank while that detail is
  // empty, so the paper still heads itself with the court, the bench and the case number to fill in by hand.
  const COURT_HEADING_KEYS: Readonly<Record<string, string>> = {
    court: 'parties.case.court', bench: 'parties.case.bench', case_number: 'parties.case.case_number',
  };
  const courtHeadingLine = (raw: string, align: BlockAlign, use: EmphasisUse | null = null): DocParagraph[] => {
    const ps = lineParagraphs(raw, align, use);
    // An old draft prints the bare blank, as it always did.
    if (!isNewPaperLayout(ctx.matter)) return ps;
    const token = /^\{\{\s*(court|bench|case_number)\s*\}\}$/.exec(raw.trim());
    const only = ps.length === 1 ? ps[0] : undefined;
    if (token === null || only === undefined || only.kind !== 'paragraph') return ps;
    if (only.runs.map((r) => r.text).join('') !== BLANK_DETAIL) return ps;
    const key = COURT_HEADING_KEYS[token[1] as string] as string;
    return [paragraph(`${translate(hindiDraft ? 'hi' : 'en', key)}: ${BLANK_DETAIL}`, align, use)];
  };

  // The body of a block without its heading: where a choice decides which wording prints under one heading.
  const lines = (spec: BlockSpec): DocParagraph[] => spec.lines.flatMap((raw) => lineParagraphs(raw, spec.align));

  // A block of template lines with its heading. Nothing to print means the part is left out, not printed empty: a
  // heading on its own is not a part.
  const block = (spec: BlockSpec, extra: readonly DocParagraph[] = []): DocBlock[] => {
    const body = [...lines(spec), ...extra];
    if (body.length === 0) return [];
    const rawHeading = spec.heading;
    const headingText = rawHeading === null ? null
      : (hindiDraft ? (hindiHeading(rawHeading) ?? fixed(rawHeading)) : rawHeading);
    const head = headingText === null || headingText.trim() === '' ? [] : [heading(headingText, 'heading')];
    return [...head, ...body];
  };

  // What the matter says about one question, in the advocate's own words, printed after the template lines.
  const answers = (key: InterviewKey, align: BlockAlign, refs: readonly string[] = []): DocParagraph[] => {
    const said = ctx.matter.interview.filter((a) => a.key === key && !a.notApplicable && hasVisibleText(a.answer));
    return [...refs.filter((ref) => hasVisibleText(ref)), ...said.map((a) => a.answer)].map((text) => paragraph(text, align));
  };

  const done = (blocks: DocBlock[]): { blocks: DocBlock[]; warnings: ExportWarning[] } => ({
    blocks,
    warnings: missing.map((token) => ({ code: 'placeholder_missing' as const, detail: token })),
  });

  switch (id) {
    // The index shell: the template's title over the template's columns. The rows come from the index plan. The title
    // and the column labels pass through the one fixed-line function, so a row a later piece adds to the table prints.
    case 'index': {
      const blocks: DocBlock[] = [];
      const indexTitle = fixed(t.index.title);
      if (t.index.title.trim() !== '') blocks.push(heading(indexTitle, 'heading'));
      if (t.index.columns.length > 0) {
        const bold = t.emphasis.bold.includes('index');
        const labels = t.index.columns.map((c) => fixed(c.label));
        const table: DocTable = {
          kind: 'table',
          id: newId(),
          columns: t.index.columns.map((c, at) => ({ label: labels[at] as string, widthPct: c.widthPct, align: c.align })),
          rows: [{ header: true, cells: labels.map((label) => ({ value: { text: label }, bold })) }],
          bookmark: null,
        };
        blocks.push(table);
      }
      return done(blocks);
    }

    // The cause title: the template's court lines and case-number line, then the numbered parties when the template
    // lays them out that way (each side labelled once), else petitioners, the template's word between the sides,
    // respondents and proforma respondents, each in register order under the template's label.
    case 'cause_title': {
      const c = t.causeTitle;
      const blocks: DocBlock[] = [];
      // The court name is a heading of the paper like MEMO OF PARTIES, INDEX and FACTS: it reads the same flag for
      // bold, so the four can never drift apart again. A type whose court line and suit number are typed in its own
      // questions prints those in place of the template's court heading and case-number line.
      if (ctx.causeTitleLines !== undefined) {
        blocks.push(paragraph(ctx.causeTitleLines.court, c.align, 'heading'));
        blocks.push(paragraph(ctx.causeTitleLines.suitNumber, c.align));
      } else {
        for (const raw of c.courtLines) {
          if (dropsBenchLine(raw, ctx.matter, ctx.document ?? ctx.matter.docTypeId)) continue;
          blocks.push(...courtHeadingLine(raw, c.align, 'heading'));
        }
        if (c.caseNumberLine.trim() !== '') blocks.push(...courtHeadingLine(c.caseNumberLine, c.align));
      }
      // The provision the document is filed under, directly below the built case-number line and above the parties.
      if (ctx.underLine !== undefined) blocks.push(paragraph(ctx.underLine, 'center'));
      if (c.partyLayout !== undefined) {
        // A paper that lays the memo of parties before the cause title prints the party block there, with its
        // particulars: the cause title is its own block and does not print the same block a second time.
        if (ctx.memoOfPartiesFirst !== true) blocks.push(...partyBlock('both'));
        return done(blocks);
      }
      const group = (parties: readonly Party[], role: SideRole): void => {
        const named = parties.filter((p) => hasDraftText(ctx.matter, p.name)).length;
        const chosen = givenLabel(role) !== undefined && !hindiDraft ? givenLabel(role) as string : sideLabel(role);
        const label = byCount ? partyLabel(chosen, named) : chosen;
        for (const p of parties) {
          if (!hasDraftText(ctx.matter, p.name)) continue;
          blocks.push(paragraph(label.trim() === '' ? p.name : `${label}: ${p.name}`, c.align));
        }
      };
      // Only a side with a named party prints, so a blank row never leaves a stray "versus" between empty sides.
      const both = namedParties(register.petitioners)
        && namedParties([...onTheOtherSide(register), ...(hasOtherPersonSide ? register.otherPerson : [])]);
      group(register.petitioners, 'petitioner');
      if (both && c.versus.trim() !== '') blocks.push(paragraph(fixed(c.versus), c.align));
      group(register.respondents, 'respondent');
      group(register.proforma, 'proforma');
      if (hasOtherPersonSide) group(register.otherPerson, 'otherPerson');
      return done(blocks);
    }

    case 'memo_of_parties': {
      const spec = t.parts.memoOfParties;
      // The memo prints what the advocate entered for each party under the party's own line, side by side as the
      // template's own list lines ask. Where the template has no party layout its lines print as they stand.
      if (t.causeTitle.partyLayout === undefined) return done(block(spec));
      const body: DocParagraph[] = [];
      for (const raw of spec.lines) {
        const list = LIST_LINE.exec(raw.trim());
        if (list === null) { body.push(...lineParagraphs(raw, spec.align)); continue; }
        const which = list[1] === 'parties' ? 'both' : list[1] === 'petitioners' ? 'petitioners' : 'respondents';
        body.push(...partyBlock(which, true));
      }
      if (body.length === 0) return done([]);
      const memoTitle = spec.heading === null ? null
        : (hindiDraft ? (hindiHeading(spec.heading) ?? fixed(spec.heading)) : spec.heading);
      const head = memoTitle === null || memoTitle.trim() === '' ? [] : [heading(memoTitle, 'heading')];
      return done([...head, ...body]);
    }

    // The declaration about an earlier petition is the advocate's choice, not a default: 'filed' prints the cases they
    // recorded and the answer they wrote, 'none_filed' prints the template's statement for it, no choice prints
    // nothing. The warnings on a missing or conflicting choice belong to buildDocument.
    case 'earlier_proceedings': {
      const spec = t.parts.earlierProceedings;
      // A choice the record contradicts prints nothing on a new draft: the download gate stops it.
      if (isNewPaperLayout(ctx.matter) && earlierPetitionStatement(ctx.matter) === 'conflict') return done([]);
      const choice = earlierPetitionInForce(ctx.matter);
      if (choice === 'filed') {
        // A new draft prints the recorded cases alone where the written answer is a bare no.
        if (isNewPaperLayout(ctx.matter) && !earlierPetitionAnswerPrinted(ctx.matter)) {
          return done(block(spec, (ctx.matter.earlierProceedingRefs ?? []).filter((ref) => hasVisibleText(ref))
            .map((ref) => paragraph(ref, spec.align))));
        }
        return done(block(spec, answers('earlier_proceedings', spec.align, ctx.matter.earlierProceedingRefs)));
      }
      const noneFiled = t.parts.noEarlierPetition;
      if (choice === 'none_filed' && earlierPetitionStatement(ctx.matter) === 'none_filed') {
        // One petitioner is "the petitioner", not "the petitioners", in English and in a Hindi draft alike. The
        // template line is the court's wording and is not edited: the word is put right as it prints.
        const said = noneFiled === undefined ? [] : lines(noneFiled);
        const sole = isNewPaperLayout(ctx.matter)
          && register.petitioners.reduce((count, p) => count + countInRow(p.name), 0) === 1;
        const fixed = sole ? said.map((p) => ({ ...p, runs: p.runs.map((run) =>
          ({ ...run, text: run.text.replace(/\bpetitioners\b/g, 'petitioner') })) })) : said;
        // An answer that produced the none_filed choice is not printed again as its own paragraph.
        return done(block(spec, [
          ...fixed,
          ...(earlierPetitionAnswerPrinted(ctx.matter) ? answers('earlier_proceedings', spec.align) : []),
        ]));
      }
      return done([]);
    }

    case 'alternative_remedy':
      return done(block(t.parts.alternativeRemedy,
        answers('maintainability_alternative_remedy', t.parts.alternativeRemedy.align)));

    case 'advocate_block': {
      const templateBlocks = block(t.parts.advocateBlock);
      const closing = noticeClosingBlocks(ctx.matter, ctx.document ?? ctx.matter.docTypeId ?? '', templateBlocks,
        t.parts.advocateBlock.align, newId, hindiDraft);
      return done(closing ?? templateBlocks);
    }

    case 'verification_block':
      return done(block(t.parts.verification));

    case 'stay_title': {
      const spec = t.parts.stayTitle;
      const rawHeading = spec.heading;
      const headingText = rawHeading === null ? null
        : (hindiDraft ? (hindiHeading(rawHeading) ?? fixed(rawHeading)) : rawHeading);
      const head = headingText === null || headingText.trim() === '' ? [] : [heading(headingText, 'heading')];
      const body: DocParagraph[] = [];
      const caseLineAt = spec.lines.findIndex((raw) => /\{\{\s*case_number\s*\}\}/.test(raw));
      const numberLineAt = caseLineAt >= 0 ? caseLineAt : spec.lines.findIndex((raw) => /\{\{\s*application_number\s*\}\}/.test(raw));
      let placed = false;
      for (const [at, raw] of spec.lines.entries()) {
        if (dropsBenchLine(raw, ctx.matter, ctx.document ?? ctx.matter.docTypeId)) continue;
        // A stay title's numbered line that carries the application number: the number of parties is not in it.
        body.push(...lineParagraphs(raw, spec.align));
        if (!placed && ctx.underLine !== undefined && at === numberLineAt) {
          body.push(paragraph(ctx.underLine, 'center'));
          placed = true;
        }
      }
      if (!placed && ctx.underLine !== undefined) {
        body.splice(Math.min(1, body.length), 0, paragraph(ctx.underLine, 'center'));
      }
      if (body.length === 0) return done([]);
      return done([...head, ...body]);
    }

    // A line of template wording set inside a drafted section. A template written before these blocks prints none.
    case 'affidavit_opening': {
      const spec = t.parts.affidavitOpening;
      if (spec === undefined) return done([]);
      const deponentName = values.deponent ?? null;
      const capacity = deponentCapacity(ctx.matter, deponentName);
      const extra = capacity === null ? [] : [paragraph(
        translate(hindiDraft ? 'hi' : 'en', 'parties.capacity.authority',
          { deponent: deponentName ?? BLANK_DETAIL, capacity: capacity.phrase(hindiDraft ? 'hi' : 'en') }),
        spec.align)];
      return done(block(spec, extra));
    }

    case 'deponent_signature': {
      const spec = t.parts.deponentSignature;
      if (spec === undefined) return done([]);
      const deponentName = values.deponent ?? null;
      const capacity = deponentCapacity(ctx.matter, deponentName);
      if (capacity !== null) {
        const name = deponentName === null || !hasVisibleText(deponentName) ? BLANK_DETAIL : deponentName.trim();
        const capLine = hindiDraft ? `${capacity.phrase('hi')} ${name}` : `${name} (${capacity.phrase('en')})`;
        const roleWord = hindiRoleLabel('deponent');
        const lines: string[] = [];
        let placed = false;
        for (const raw of spec.lines) {
          const isRole = raw.trim().toLowerCase() === 'deponent' || raw.trim() === (roleWord ?? '');
          lines.push(hindiDraft && raw.trim().toLowerCase() === 'deponent' ? (roleWord ?? raw) : raw);
          if (isRole && !placed) { lines.push(capLine); placed = true; }
        }
        if (!placed) lines.push(capLine);
        return done(block({ ...spec, lines }));
      }
      const word = hindiDraft ? hindiRoleLabel('deponent') : null;
      const lines = word === null ? spec.lines
        : spec.lines.map((line) => (line.trim().toLowerCase() === 'deponent' ? word : line));
      return done(block({ ...spec, lines }));
    }

    case 'prayer_lead':
      return done(t.parts.prayerLead === undefined ? [] : block(t.parts.prayerLead));
  }
};
