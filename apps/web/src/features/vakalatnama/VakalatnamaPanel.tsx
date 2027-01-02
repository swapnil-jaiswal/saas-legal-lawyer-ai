// The vakalatnama panel: the parties who sign, the advocate, the powers and the download of one page. Every change is
// written to the draft at once, so nothing typed is lost. What the paper prints is decided by the core, not here.
import { Fragment, useId, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { definitionFor } from '@arzi/core/buildDocument';
import { hindiPartyLabel, sameEnglishLabel } from '@arzi/core/hindiPrint';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { clientAgeConflict, clientKindOf, isAgeUnknown, unguardedMinors } from '@arzi/core/vakalatnama/fields';
import { isNewPaperLayout } from '@arzi/core/paperLayout';
import { useUiLang } from '../../i18n/language';
import type {
  ReadVakalatnamaFieldsFn,
  VakalatnamaClientKind,
  VakalatnamaFields,
  VakalatnamaGap,
  VakalatnamaGapsFn,
  WriteVakalatnamaFieldFn,
} from '@arzi/core/vakalatnama/contract';
import type { T } from '../../contractNext';
import { DateWords, dateBoxDescribedBy } from '../shared/DateWords';
import './vakalatnama.css';

/** The core functions the panel uses: how the fields are read and written, what is blank, and who can sign. */
export interface VakalatnamaCore {
  read: ReadVakalatnamaFieldsFn;
  write: WriteVakalatnamaFieldFn;
  gaps: VakalatnamaGapsFn;
  clients: (matter: MatterBodyV1) => Party[];
}

export type VakalatnamaSaveResult = 'saved' | 'no_template' | 'failed' | 'hidden_name';

export interface VakalatnamaPanelProps {
  t: T;
  matter: MatterBodyV1;
  core: VakalatnamaCore;
  onFields: (next: Record<string, string>) => void;
  save: () => Promise<VakalatnamaSaveResult>;
  onClose: () => void;
}

const STATUS_KEY: Record<VakalatnamaSaveResult, string> = {
  saved: 'vakalatnama.downloaded',
  no_template: 'vakalatnama.no_template',
  failed: 'vakalatnama.failed',
  hidden_name: 'vakalatnama.hidden_name',
};

const GAP_KEY: Record<VakalatnamaGap, string> = {
  court: 'vakalatnama.gap.court',
  bench: 'vakalatnama.gap.bench',
  case_number: 'vakalatnama.gap.case_number',
  clients: 'vakalatnama.gap.clients',
  advocates: 'vakalatnama.gap.advocates',
  address: 'vakalatnama.gap.address',
  mobile: 'vakalatnama.gap.mobile',
  place: 'vakalatnama.gap.place',
  date: 'vakalatnama.gap.date',
  signatory_for: 'vakalatnama.signatory_for_gap',
  guardian: 'vakalatnama.guardian_gap',
  age_unknown: 'vakalatnama.age_unknown_gap',
  client_unanswered: 'vakalatnama.client_unanswered_gap',
  client_age_conflict: 'vakalatnama.client_age_conflict_gap',
};

const KIND_KEY: Record<VakalatnamaClientKind, string> = {
  adult: 'vakalatnama.kind.adult',
  minor: 'vakalatnama.kind.minor',
  not_answered: 'vakalatnama.kind.not_answered',
};
const KINDS: readonly VakalatnamaClientKind[] = ['adult', 'minor', 'not_answered'];

// The role after each name in the tick list, in the screen language. A role with no word here shows none.
const ROLE_KEY: Partial<Record<Party['role'], string>> = {
  petitioner: 'workspace.role.petitioner',
  respondent: 'workspace.role.respondent',
  proforma_respondent: 'workspace.role.proforma_respondent',
  other_person: 'vakalatnama.role.other_person',
};

export function VakalatnamaPanel(props: VakalatnamaPanelProps): ReactElement {
  const { t, matter, core, onFields, save, onClose } = props;
  // The status belongs to the last save, so it stays empty until the paper is asked for.
  const [status, setStatus] = useState<VakalatnamaSaveResult | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const prefix = useId();
  const lang = useUiLang();

  // The role in the document's own word (appellant, plaintiff) where the paper names its own sides, else the screen's.
  // The paper is read from the same definition the cause title reads. Whether the paper has its own sides is decided
  // for the paper, not one word at a time: an appeal's Respondent is spelled like the petition's, yet the appeal
  // paper prints its own Hindi word for it.
  const definition = definitionFor(matter.docTypeId ?? 'petition');
  const namedSide = (role: Party['role']) => definition?.parties.find((side) => side.role === role)?.label;
  const namedPetitioner = namedSide('petitioner');
  const namedRespondent = namedSide('respondent');
  const ownSides = namedPetitioner !== undefined && namedRespondent !== undefined
    && !(sameEnglishLabel(namedPetitioner, 'Petitioner') && sameEnglishLabel(namedRespondent, 'Respondent'));
  const roleWord = (role: Party['role']): string | null => {
    const key = ROLE_KEY[role];
    if (key === undefined) return null;
    const named = namedSide(role);
    const usual = role === 'petitioner' ? 'Petitioner' : role === 'respondent' ? 'Respondent' : null;
    if (named === undefined || usual === null || !ownSides) return t(key);
    if (lang === 'hi') {
      const ownHindi = hindiPartyLabel(named);
      // Never an English side word on a Hindi screen: the paper's own Hindi word, as the Hindi cause title prints it,
      // when the catalogue has one, else the screen's own Hindi role word.
      return ownHindi ?? t(key);
    }
    return named.replace(/^[\s.\u2026]+/, '').replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase();
  };

  const fields = core.read(matter);
  const parties = core.clients(matter);
  const blanks = core.gaps(matter, fields);

  const set = <K extends keyof VakalatnamaFields>(key: K, value: VakalatnamaFields[K]) => {
    onFields(core.write(matter, key, value));
  };

  // The ticked ids are kept in the order of the party register, as the core expects.
  const toggleClient = (id: string, ticked: boolean) => {
    set('clients', parties.map((party) => party.id).filter((held) => (held === id ? !ticked : fields.clients.includes(held))));
  };

  // One download at a time: a press while the first is still being prepared does nothing, and a new attempt
  // clears the earlier status line before it starts so a failure stands alone.
  const downloadPaper = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setStatus(null);
    let result: VakalatnamaSaveResult;
    try {
      result = await save();
    } catch {
      result = 'failed';
    }
    savingRef.current = false;
    setSaving(false);
    setStatus(result);
  };

  const titleId = `${prefix}-title`;
  // The signatory's client is asked for when more than one client is ticked, or none is chosen yet.
  const signForId = `${prefix}-signatory-for`;
  const askSignFor = fields.signatory.trim() !== '' && (fields.clients.length > 1 || fields.signatoryFor === '');
  const textField = (key: 'address' | 'mobile' | 'email' | 'signatory' | 'place', labelKey: string, hintKey?: string) => {
    const id = `${prefix}-${key}`;
    const hintId = `${id}-hint`;
    return (
      <div className="vakal__field" key={key}>
        <label className="vakal__label" htmlFor={id}>{t(labelKey)}</label>
        {hintKey === undefined ? null : <p id={hintId} className="vakal__hint">{t(hintKey)}</p>}
        <input
          id={id}
          className="vakal__input"
          type="text"
          value={fields[key]}
          aria-describedby={hintKey === undefined ? undefined : hintId}
          onChange={(event) => set(key, event.target.value)}
        />
      </div>
    );
  };

  const dateId = `${prefix}-date`;
  // The signatory sentence is said on its own below the list: it is not a blank line.
  // A minor's sentence is said below the list too, one for each minor, with the name in it.
  const printedBlanks = blanks.filter((blank) => blank !== 'signatory_for' && blank !== 'guardian' && blank !== 'age_unknown'
    && blank !== 'client_unanswered' && blank !== 'client_age_conflict');
  const blanksText = printedBlanks.map((blank) => t(GAP_KEY[blank])).join(', ');
  const settleHintId = `${prefix}-settle-hint`;

  return (
    <section className="vakal" aria-labelledby={titleId}>
      <h2 id={titleId} tabIndex={-1} className="vakal__heading">{t('vakalatnama.open')}</h2>
      <p className="vakal__intro">{t('vakalatnama.intro')}</p>
      <p role="note" className="vakal__note">{t('vakalatnama.unconfirmed')}</p>

      <fieldset className="vakal__group">
        <legend>{t('vakalatnama.who_signs')}</legend>
        {parties.length === 0 ? (
          <p className="vakal__hint">{t('vakalatnama.no_parties')}</p>
        ) : parties.map((party) => {
          const ticked = fields.clients.includes(party.id);
          const role = roleWord(party.role);
          const roleId = `${prefix}-role-${party.id}`;
          return (
            <Fragment key={party.id}>
              <label className="vakal__check">
                <input type="checkbox" checked={ticked} aria-describedby={role === null ? undefined : roleId}
                  onChange={() => toggleClient(party.id, ticked)} />
                <span>{party.name}</span>
              </label>
              {role === null ? null : <span id={roleId} className="vakal__hint">{`(${role})`}</span>}
              {ticked && isNewPaperLayout(matter) ? (
                <select
                  className="vakal__input vakal__kind"
                  aria-label={`${party.name}: ${t('vakalatnama.client_kind')}`}
                  value={clientKindOf(matter, party, fields)}
                  onChange={(event) => set('clientKinds', { ...fields.clientKinds, [party.id]: event.target.value as VakalatnamaClientKind })}
                >
                  {KINDS.map((kind) => <option key={kind} value={kind}>{t(KIND_KEY[kind])}</option>)}
                </select>
              ) : null}
            </Fragment>
          );
        })}
      </fieldset>

      <div className="vakal__field">
        <label className="vakal__label" htmlFor={`${prefix}-advocates`}>{t('vakalatnama.advocates')}</label>
        <textarea
          id={`${prefix}-advocates`}
          className="vakal__input vakal__textarea"
          rows={4}
          value={fields.advocates}
          onChange={(event) => set('advocates', event.target.value)}
        />
      </div>

      {textField('address', 'vakalatnama.address')}
      {textField('mobile', 'vakalatnama.mobile')}
      {textField('email', 'vakalatnama.email')}
      {textField('signatory', 'vakalatnama.signatory', 'vakalatnama.signatory_hint')}
      {askSignFor ? (
        <div className="vakal__field">
          <label className="vakal__label" htmlFor={signForId}>{t('vakalatnama.signatory_for')}</label>
          <select id={signForId} className="vakal__input" value={fields.signatoryFor}
            onChange={(event) => set('signatoryFor', event.target.value)}>
            <option value="" />
            {parties.filter((party) => fields.clients.includes(party.id)).map((party) => (
              <option key={party.id} value={party.id}>{party.name}</option>
            ))}
          </select>
        </div>
      ) : null}

      <div className="vakal__field">
        <label className="vakal__label" htmlFor={dateId}>{t('vakalatnama.date')}</label>
        <input
          id={dateId}
          className="vakal__input"
          type="date"
          value={fields.date}
          aria-describedby={dateBoxDescribedBy(dateId, fields.date)}
          onChange={(event) => set('date', event.target.value)}
        />
        <DateWords id={dateId} value={fields.date} />
      </div>
      {textField('place', 'vakalatnama.place')}

      <fieldset className="vakal__group">
        <legend>{t('vakalatnama.powers_legend')}</legend>
        <label className="vakal__check">
          <input
            type="checkbox"
            checked={fields.settle}
            aria-describedby={settleHintId}
            onChange={(event) => set('settle', event.target.checked)}
          />
          <span>{t('vakalatnama.settle')}</span>
        </label>
        <p id={settleHintId} className="vakal__hint">{t('vakalatnama.settle_hint')}</p>
        <label className="vakal__check">
          <input type="checkbox" checked={fields.money} onChange={(event) => set('money', event.target.checked)} />
          <span>{t('vakalatnama.money')}</span>
        </label>
      </fieldset>

      <label className="vakal__check">
        <input type="checkbox" checked={fields.witness} onChange={(event) => set('witness', event.target.checked)} />
        <span>{t('vakalatnama.witness')}</span>
      </label>

      <p role="note" className="vakal__note">{t('vakalatnama.stamps')}</p>
      {printedBlanks.length === 0 ? null : <p className="vakal__hint">{t('vakalatnama.gaps', { list: blanksText })}</p>}
      {blanks.includes('signatory_for') ? <p className="vakal__hint">{t(GAP_KEY.signatory_for)}</p> : null}
      {unguardedMinors(matter, fields).map((party) => (
        <p key={party.id} className="vakal__hint">{t(GAP_KEY.guardian, { name: party.name })}</p>
      ))}
      {blanks.includes('age_unknown') ? parties.filter((party) => fields.clients.includes(party.id) && isAgeUnknown(party)).map((party) => (
        <p key={party.id} className="vakal__hint">{t(GAP_KEY.age_unknown, { name: party.name })}</p>
      )) : null}
      {blanks.includes('client_unanswered') ? parties.filter((party) => fields.clients.includes(party.id) && clientKindOf(matter, party, fields) === 'not_answered').map((party) => (
        <p key={party.id} className="vakal__hint">{t(GAP_KEY.client_unanswered, { name: party.name })}</p>
      )) : null}
      {blanks.includes('client_age_conflict') ? parties.filter((party) => fields.clients.includes(party.id) && clientAgeConflict(matter, party, fields)).map((party) => (
        <p key={party.id} className="vakal__hint">{t(GAP_KEY.client_age_conflict, { name: party.name })}</p>
      )) : null}

      <div className="vakal__actions">
        <button type="button" className="vakal__button" disabled={saving} onClick={() => { void downloadPaper(); }}>
          {t('vakalatnama.download')}
        </button>
        <button type="button" className="vakal__button" onClick={onClose}>{t('vakalatnama.close')}</button>
      </div>
      <p role="status" aria-live="polite" className="vakal__status">{status === null ? '' : t(STATUS_KEY[status])}</p>
    </section>
  );
}
