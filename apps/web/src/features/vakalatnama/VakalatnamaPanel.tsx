// The vakalatnama panel: the parties who sign, the advocate, the powers and the download of one page. Every change is
// written to the draft at once, so nothing typed is lost. What the paper prints is decided by the core, not here.
import { useId, useState } from 'react';
import type { ReactElement } from 'react';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import type {
  ReadVakalatnamaFieldsFn,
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

export type VakalatnamaSaveResult = 'saved' | 'no_template' | 'failed';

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
};

const GAP_KEY: Record<VakalatnamaGap, string> = {
  clients: 'vakalatnama.gap.clients',
  advocates: 'vakalatnama.gap.advocates',
  address: 'vakalatnama.gap.address',
  mobile: 'vakalatnama.gap.mobile',
  place: 'vakalatnama.gap.place',
  date: 'vakalatnama.gap.date',
};

export function VakalatnamaPanel(props: VakalatnamaPanelProps): ReactElement {
  const { t, matter, core, onFields, save, onClose } = props;
  // The status belongs to the last save, so it stays empty until the paper is asked for.
  const [status, setStatus] = useState<VakalatnamaSaveResult | null>(null);
  const [saving, setSaving] = useState(false);
  const prefix = useId();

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

  const downloadPaper = async () => {
    setSaving(true);
    let result: VakalatnamaSaveResult;
    try {
      result = await save();
    } catch {
      result = 'failed';
    }
    setSaving(false);
    setStatus(result);
  };

  const titleId = `${prefix}-title`;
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
  const blanksText = blanks.map((blank) => t(GAP_KEY[blank])).join(', ');
  const settleHintId = `${prefix}-settle-hint`;

  return (
    <section className="vakal" aria-labelledby={titleId}>
      <h2 id={titleId} className="vakal__heading">{t('vakalatnama.open')}</h2>
      <p className="vakal__intro">{t('vakalatnama.intro')}</p>
      <p role="note" className="vakal__note">{t('vakalatnama.unconfirmed')}</p>

      <fieldset className="vakal__group">
        <legend>{t('vakalatnama.who_signs')}</legend>
        {parties.length === 0 ? (
          <p className="vakal__hint">{t('vakalatnama.no_parties')}</p>
        ) : parties.map((party) => {
          const ticked = fields.clients.includes(party.id);
          return (
            <label key={party.id} className="vakal__check">
              <input type="checkbox" checked={ticked} onChange={() => toggleClient(party.id, ticked)} />
              <span>{party.name}</span>
            </label>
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
      {blanks.length === 0 ? null : <p className="vakal__hint">{t('vakalatnama.gaps', { list: blanksText })}</p>}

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
