// The outgoing body in readable form (decision 6.10). The text is read from the json string alone, never from the
// matter: it is the same masked text that is sent, so nothing unmasked can appear here. Parts the body does not carry
// are left out; every part with words that it does carry is shown, under its own heading or under "Also sent". The
// exact body stays behind a fold as a cross-check; a body that cannot be read shows only that fold, open.
import { useCallback, useMemo } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useT, useUiLang } from '../../i18n/language';
import { definitionFor } from '@arzi/core/buildDocument';
import { docAnswerScreenLine } from '@arzi/core/docAnswers';
import { resolveContextText } from '@arzi/core/contextRefs';
import type { PrintedLabelSource } from '@arzi/core/contextRefs';
import type { ScreenLanguage } from '@arzi/core/docAnswers';
import type { DocumentId } from '@arzi/core/matter';
import { applicationSidesOfParty } from '@arzi/core/causeLabels';
import { screenDate } from '@arzi/core/screenDate';
import { Fold } from '../../ui/Fold';
import { hiddenMarkWords, readableNodes, tokenLabels } from '../matter/MaskPreview';
import { sectionName } from '../questions/questionGroups';
import { docTypeName } from '../doctype/docTypeName';
import type { NamedParty } from '../matter/MaskPreview';

export interface SentContentProps {
  /** The masked body, as it will be sent. */
  json: string;
  /**
   * The registered parties the body was masked with (hidden words left out), as MaskPreview reads them. A chip is
   * labelled from their numbering, the masker's own; without them every token stays as it is. The body alone cannot
   * say whose token is whose: it carries no hidden flag, no chosen role and no relatives.
   */
  parties?: readonly NamedParty[];
  /**
   * The workspace's document type, shown as a label only when the body itself names none (a petition or a stay
   * sends no type). It is never read into the body, so the bytes sent stay the same.
   */
  docType?: string;
  /**
   * The printed labels of the stored paper, when the workspace has them. A paragraph mark left in a context text is
   * shown as the label that paper prints; without them the neutral words stand ("an earlier paragraph"). The list
   * position is never a label: grounds print as letters or roman numerals, not as 1, 2, 3.
   */
  contextLabels?: PrintedLabelSource;
}

const partStyle: CSSProperties = { margin: '0 0 12px', minWidth: 0, maxWidth: '100%' };
const headingStyle: CSSProperties = { margin: '0 0 4px', fontSize: '0.9375rem', fontWeight: 600, color: 'var(--ink-soft)' };
const textStyle: CSSProperties = {
  margin: 0, fontSize: '1.125rem', lineHeight: '28px', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxWidth: '100%',
};
const listStyle: CSSProperties = { margin: 0, paddingLeft: 22, maxWidth: '100%' };
const itemStyle: CSSProperties = { ...textStyle, margin: '0 0 6px' };
const sourceStyle: CSSProperties = {
  display: 'block', margin: '2px 0 0', fontSize: '0.875rem', color: 'var(--ink-soft)', overflowWrap: 'anywhere',
};
// The exact body, in the box the preview has always shown: var(--small-text) (13 px on a laptop, 14 on a phone), a small scroll area, wrapping inside the sheet.
const technicalStyle: CSSProperties = {
  margin: 0, padding: 8, maxHeight: 240, overflow: 'auto', maxWidth: '100%',
  overflowWrap: 'anywhere', whiteSpace: 'pre-wrap', fontSize: 'var(--small-text, 13px)', background: 'var(--neutral-bg)',
};

type Rec = Record<string, unknown>;
const isRec = (value: unknown): value is Rec => typeof value === 'object' && value !== null && !Array.isArray(value);
const textIn = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const listIn = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** One quoted passage of the body: its masked text and the line naming where it came from, when the body has one. */
interface QuotedPassage { text: string; source: string }

/** One group of text under a heading of its own; lines are shown in the order the body sends them. */
interface Group { heading: string; lines: string[] }

interface OutgoingParts {
  /** The section the body asks for, by its id; null when the body carries none. */
  sectionId: string | null;
  /** The document type the body belongs to, when known, so its section names use that type's own words. */
  docTypeId: string;
  /** Confirmed facts and dates, in the order the body sends them. */
  facts: string[];
  /** The advocate's instruction for a revision; null on a fresh draft. */
  instruction: string | null;
  passages: QuotedPassage[];
  /** Every other part with a heading of its own (parties, answers, order, relief, annexures, paragraphs). */
  groups: Group[];
  /** Text the body carries that has no heading of its own, so that nothing sent is left off the screen. */
  also: string[];
  /** The workspace's document type when the body does not send it (a petition or a stay): shown, never as sent. */
  typeNotSent: string | null;
}

// Keys whose values name a record, a task or a choice rather than carry words of the matter. They are shown only in
// the exact text; every other string in the body appears in the readable view.
export const TECHNICAL_KEYS: ReadonlySet<string> = new Set([
  'matterId', 'requestId', 'task', 'sectionId', 'id', 'factIds', 'role', 'key', 'language', 'basis', 'annexure',
]);

// No parties handed in: no token has a readable chip and each stays as it is.
const NO_PARTIES: readonly NamedParty[] = [];

/** Every string in the body with its path, so the parts shown can be ticked off and the rest put under "Also sent". */
const stringsIn = (value: unknown, path: string, key: string, out: { path: string; key: string; text: string }[]): void => {
  if (typeof value === 'string') {
    out.push({ path, key, text: value });
  } else if (Array.isArray(value)) {
    value.forEach((item, index) => stringsIn(item, `${path}/${index}`, key, out));
  } else if (isRec(value)) {
    for (const [name, item] of Object.entries(value)) stringsIn(item, `${path}/${name}`, name, out);
  }
};

const parseOutgoing = (json: string, sectionName: (id: string, docType?: string) => string,
  label: (key: string) => string, language: ScreenLanguage, docTypeLine: (id: string) => string,
  workspaceDocType = '',
  contextLabels: PrintedLabelSource = { get: () => undefined },
): OutgoingParts | null => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isRec(parsed)) return null;

  // The paths whose text a heading above already shows.
  const shown = new Set<string>();
  const take = (value: unknown, path: string): string => {
    const text = textIn(value);
    if (typeof value === 'string') shown.add(path);
    return text;
  };
  const groups: Group[] = [];
  const addGroup = (heading: string, lines: string[]): void => {
    const kept = lines.filter((line) => line !== '');
    if (kept.length > 0) groups.push({ heading, lines: kept });
  };
  const joined = (...parts: string[]): string => parts.filter((part) => part !== '').join(' — ');

  const docType = textIn(parsed.docType);
  // The document type is a value the body sends: it stays on the screen as a readable line under its label, and a
  // type this build does not know keeps its raw id rather than being hidden.
  const bodyNamesType = typeof parsed.docType === 'string' && docType !== '';
  // A body that names no type (a petition or a stay) still shows a type, as a label only: the document the previewed
  // section belongs to. A stay section drafted inside a writ petition belongs to the stay, not to the petition.
  const previewedSection = textIn(parsed.sectionId);
  const holdsSection = (id: string): boolean =>
    definitionFor(id as DocumentId)?.sections.some((one) => one.key === previewedSection) ?? false;
  const fallbackType = workspaceDocType !== '' && previewedSection !== '' && !holdsSection(workspaceDocType)
    && holdsSection('stay') ? 'stay' : workspaceDocType;
  const docTypeShown = bodyNamesType || fallbackType !== '';
  const typeShown = bodyNamesType ? docType : fallbackType;
  if (typeof parsed.docType === 'string') shown.add('/docType');
  const definition = docType === '' ? null : definitionFor(docType as DocumentId);
  const sectionId = textIn(parsed.sectionId);
  const facts: string[] = [];
  if (isRec(parsed.matter)) {
    const m = parsed.matter;
    for (const [index, fact] of listIn(m.facts).entries()) {
      if (!isRec(fact)) continue;
      const text = take(fact.text, `/matter/facts/${index}/text`);
      if (text !== '') facts.push(text);
    }
    for (const [index, entry] of listIn(m.chronology).entries()) {
      if (!isRec(entry)) continue;
      const date = take(entry.dateText, `/matter/chronology/${index}/dateText`);
      const event = take(entry.event, `/matter/chronology/${index}/event`);
      const line = date === '' ? event : event === '' ? date : `${date} — ${event}`;
      if (line !== '') facts.push(line);
    }
    addGroup(label('parties'), listIn(m.parties).map((party, index) => (isRec(party)
      ? joined(take(party.name, `/matter/parties/${index}/name`), take(party.description, `/matter/parties/${index}/description`))
      : '')));
    addGroup(label('interview'), listIn(m.interview).map((item, index) => (isRec(item)
      ? take(item.answer, `/matter/interview/${index}/answer`) : '')));
    addGroup(label('answers'), listIn(m.answers).map((item, index) => {
      if (!isRec(item)) return '';
      const question = take(item.question, `/matter/answers/${index}/question`);
      const answer = take(item.answer, `/matter/answers/${index}/answer`);
      const shown = docAnswerScreenLine(definition, { question, answer }, language);
      return joined(shown.question, shown.answer);
    }));
    if (isRec(m.impugnedOrder)) {
      const order = m.impugnedOrder;
      addGroup(label('order'), [
        joined(take(order.authority, '/matter/impugnedOrder/authority'), take(order.dateText, '/matter/impugnedOrder/dateText')),
        take(order.text, '/matter/impugnedOrder/text'),
      ]);
    }
    addGroup(label('relief'), [take(m.reliefSought, '/matter/reliefSought')]);
    if (isRec(m.stay)) addGroup(label('interim'), [take(m.stay.interimRelief, '/matter/stay/interimRelief')]);
    addGroup(label('annexures'), listIn(m.annexures).map((item, index) => (isRec(item)
      ? joined(take(item.label, `/matter/annexures/${index}/label`), take(item.description, `/matter/annexures/${index}/description`))
      : '')));
  }

  const paragraphLines = (section: Rec, path: string, resolve?: (text: string) => string): string[] => listIn(section.paragraphs).map((item, index) => {
    if (!isRec(item)) return '';
    const text = take(item.text, `${path}/paragraphs/${index}/text`);
    return resolve === undefined ? text : resolve(text);
  });
  if (isRec(parsed.current)) addGroup(label('current'), paragraphLines(parsed.current, '/current'));
  // A paragraph mark left in a context text is shown with the label the stored paper prints, or the neutral words
  // when that label is not known, through the same function the request builder uses; a body already resolved by the
  // builder passes through unchanged. The list position is never used as a label.
  const contextLanguage = parsed.language === 'hi' ? 'hi' : 'en';
  const resolveContext = (text: string): string => resolveContextText(text, contextLabels, contextLanguage);
  for (const [index, section] of listIn(parsed.context).entries()) {
    if (!isRec(section)) continue;
    const name = textIn(section.sectionId);
    addGroup(name === '' ? label('context') : `${label('context')}: ${sectionName(name, typeShown)}`,
      paragraphLines(section, `/context/${index}`, resolveContext));
  }

  const instruction = take(parsed.instruction, '/instruction');

  const passages: QuotedPassage[] = [];
  for (const [index, entry] of listIn(parsed.authorities).entries()) {
    if (!isRec(entry)) continue;
    const title = take(entry.title, `/authorities/${index}/title`);
    const citation = take(entry.citation, `/authorities/${index}/citation`);
    const source = [title, citation].filter((part) => part !== '').join(', ');
    for (const [at, passage] of listIn(entry.passages).entries()) {
      if (!isRec(passage)) continue;
      const text = take(passage.text, `/authorities/${index}/passages/${at}/text`);
      if (text !== '') passages.push({ text, source });
    }
  }

  // Whatever the headings above leave out, apart from record ids and the like, is still shown.
  const all: { path: string; key: string; text: string }[] = [];
  stringsIn(parsed, '', '', all);
  const also = [
    // Only a type the body itself carries is listed as sent.
    ...(bodyNamesType ? [docTypeLine(typeShown)] : []),
    ...all
      .filter((item) => !shown.has(item.path) && !TECHNICAL_KEYS.has(item.key) && item.text.trim() !== '')
      // The request's own day is read on screen in words; the body keeps its ISO day.
      .map((item) => (item.path === '/today' ? screenDate(item.text.trim(), language) : item.text.trim())),
  ];

  return {
    sectionId: sectionId === '' ? null : sectionId, docTypeId: typeShown, facts, instruction: instruction === '' ? null : instruction, passages,
    groups, also, typeNotSent: docTypeShown && !bodyNamesType ? docTypeLine(typeShown) : null,
  };
};

export function SentContent({ json, parties = NO_PARTIES, docType = '', contextLabels }: SentContentProps) {
  const t = useT();
  const language = useUiLang();
  // The section's own name in the interface language: the definition title looked up under its catalogue slug, so a
  // section key added by a later definition still reads its English or Hindi title rather than its raw id.
  // The words change with the language, so the parts are read again when it changes.
  const parts = useMemo(() => parseOutgoing(json, (id, type) => sectionName(t, id, type),
    (key) => t(`stagesix_sheet.${key}`), language, (id) => `${t('doctype.label')}: ${docTypeName(id, t)}`, docType,
    contextLabels),
    [json, t, language, docType, contextLabels]);
  // The chips come from the register the masker numbered, by the same rule as MaskPreview: [[PARTY_n]] is the n-th
  // registered party. A relative, a hidden word and a party whose role is not chosen yet keep their literal token,
  // or read as a hidden name with what the register knows, never as raw code.
  const newNames = applicationSidesOfParty(parties[0]);
  const labels = useMemo(() => tokenLabels(parties, t, docType === '' ? undefined : docType, newNames),
    [parties, t, docType, newNames]);
  const hiddenMark = useCallback((number: string): string =>
    hiddenMarkWords(parties, Number(number), t, docType === '' ? undefined : docType), [parties, t, docType]);
  // Every line of the readable view is drawn with its party tokens as role chips; the exact text keeps the tokens.
  const readable = (text: string, keyPrefix: string): ReactNode[] => readableNodes(text, labels, keyPrefix, hiddenMark);

  const exact = (
    <Fold title={t('stagesix_sheet.exact_body')} defaultOpen={parts === null}>
      <pre style={technicalStyle} tabIndex={0} aria-label={t('sections.preview.body')}>{json}</pre>
    </Fold>
  );

  if (parts === null) return <div className="sent-content">{exact}</div>;

  return (
    <div className="sent-content">
      {parts.typeNotSent === null ? null : (
        <p className="sent-content__not-sent" style={textStyle}>
          {parts.typeNotSent} <span style={sourceStyle}>({t('stagesix_sheet.type_not_sent')})</span>
        </p>
      )}
      {parts.sectionId === null ? null : (
        <section className="sent-content__part" style={partStyle}>
          <h3 style={headingStyle}>{t('stagesix_sheet.section')}</h3>
          <p style={textStyle}>{sectionName(t, parts.sectionId, parts.docTypeId)}</p>
        </section>
      )}
      {parts.facts.length === 0 ? null : (
        <section className="sent-content__part" style={partStyle}>
          <h3 style={headingStyle}>{t('stagesix_sheet.facts')}</h3>
          <ul style={listStyle}>
            {parts.facts.map((fact, index) => (
              <li key={`${index}-${fact}`} style={itemStyle}>{readable(fact, `fact-${index}`)}</li>
            ))}
          </ul>
        </section>
      )}
      {parts.groups.map((group, index) => (
        <section key={`${index}-${group.heading}`} className="sent-content__part" style={partStyle}>
          <h3 style={headingStyle}>{group.heading}</h3>
          <ul style={listStyle}>
            {group.lines.map((line, at) => (
              <li key={`${at}-${line}`} style={itemStyle}>{readable(line, `group-${index}-${at}`)}</li>
            ))}
          </ul>
        </section>
      ))}
      {parts.instruction === null ? null : (
        <section className="sent-content__part" style={partStyle}>
          <h3 style={headingStyle}>{t('stagesix_sheet.instructions')}</h3>
          <p style={textStyle}>{readable(parts.instruction, 'instruction')}</p>
        </section>
      )}
      {parts.passages.length === 0 ? null : (
        <section className="sent-content__part" style={partStyle}>
          <h3 style={headingStyle}>{t('stagesix_sheet.passages')}</h3>
          <ul style={listStyle}>
            {parts.passages.map((passage, index) => (
              <li key={`${index}-${passage.text}`} style={itemStyle}>
                {readable(passage.text, `passage-${index}`)}
                {passage.source === '' ? null : <span style={sourceStyle}>{passage.source}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {parts.also.length === 0 ? null : (
        <section className="sent-content__part" style={partStyle}>
          <h3 style={headingStyle}>{t('stagesix_sheet.also')}</h3>
          <ul style={listStyle}>
            {parts.also.map((line, index) => (
              <li key={`${index}-${line}`} style={itemStyle}>{readable(line, `also-${index}`)}</li>
            ))}
          </ul>
        </section>
      )}
      {exact}
    </div>
  );
}
