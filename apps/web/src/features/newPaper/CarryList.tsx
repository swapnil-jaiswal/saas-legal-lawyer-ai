// F1: the tick list of "New paper from this case", with the roles to confirm. Contract: ../../contractNewPaper.ts.
//
// One checkbox for each offer, named by new_paper.carry.<key>. The hidden words are ticked and disabled, with
// new_paper.hidden_always beside them. While the parties are ticked: one select for each party, named by
// new_paper.role_of with the party's name, with the roleOptions (parties.role.<role>), the party's stored role when the
// options lack it, and new_paper.role_not_chosen (empty value, null in roles); then the checkbox new_paper.roles_confirm.
// A change of a role takes the confirmation back.
import { Fragment, useId } from 'react';
import type { CSSProperties, FC } from 'react';
import type { PartyRole } from '@arzi/core/matter';
import type { CarryKey } from '@arzi/core/newPaperTypes';
import type { CarryListProps } from '../../contractNewPaper';

// The rows whose words take a count, and the others that name only the thing they carry.
const COUNTED_KEYS: ReadonlySet<string> = new Set(['parties', 'facts', 'chronology', 'hidden_words']);

const sectionStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0 };
const listStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' };
const rowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, maxWidth: '100%',
  minWidth: 0, minHeight: 44 };
const boxStyle: CSSProperties = { boxSizing: 'border-box', flex: '0 0 auto', width: 24, height: 24, margin: 0 };
const labelStyle: CSSProperties = { display: 'flex', alignItems: 'center', flex: '1 1 auto', maxWidth: '100%',
  minWidth: 0, minHeight: 44, fontSize: '1rem', lineHeight: '24px', overflowWrap: 'anywhere' };
const noteStyle: CSSProperties = { flexBasis: '100%', margin: '0 0 8px', fontSize: 'var(--small-text, 13px)',
  overflowWrap: 'anywhere' };
const rolesStyle: CSSProperties = { margin: '4px 0 0', maxWidth: '100%', minWidth: 0 };
const roleRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8,
  marginBottom: 8, maxWidth: '100%', minWidth: 0 };
const controlStyle: CSSProperties = { boxSizing: 'border-box', display: 'block', width: '100%', minWidth: 0,
  padding: '6px 8px', fontSize: '1rem' };
const alertStyle: CSSProperties = { margin: '8px 0 0', fontSize: '0.875rem', overflowWrap: 'anywhere' };

const uniqueRoles = (roleOptions: readonly PartyRole[], extra: PartyRole | null): PartyRole[] => {
  const roles: PartyRole[] = [];
  for (const role of roleOptions) if (!roles.includes(role)) roles.push(role);
  if (extra !== null && !roles.includes(extra)) roles.push(extra);
  return roles;
};

export const CarryList: FC<CarryListProps> = ({ t, offers, parties, roleOptions, value, onChange, showRolesRequired }) => {
  const prefix = useId();
  const confirmId = `${prefix}-roles-confirm`;

  const setPick = (key: CarryKey, ticked: boolean): void => {
    onChange({ ...value, picks: { ...value.picks, [key]: ticked } });
  };

  // A role handed back as the empty string means "Role not chosen", stored as null in roles.
  const setRole = (partyId: string, next: string): void => {
    onChange({
      ...value,
      roles: { ...value.roles, [partyId]: next === '' ? null : (next as PartyRole) },
      rolesConfirmed: false,
    });
  };

  return (
    <section className="card" style={sectionStyle}>
      <ul style={listStyle}>
        {offers.map((offer) => {
          const boxId = `${prefix}-${offer.key}`;
          const label = COUNTED_KEYS.has(offer.key)
            ? t(`new_paper.carry.${offer.key}`, { count: offer.count })
            : t(`new_paper.carry.${offer.key}`);
          const checked = offer.key === 'hidden_words' ? offer.ticked : value.picks[offer.key];
          const disabled = !offer.available || offer.locked;
          return (
            <Fragment key={offer.key}>
              <li style={rowStyle}>
                <input
                  id={boxId}
                  type="checkbox"
                  style={boxStyle}
                  checked={checked}
                  disabled={disabled}
                  onChange={(event) => {
                    if (offer.key === 'hidden_words') return;
                    setPick(offer.key, event.target.checked);
                  }}
                />
                <label htmlFor={boxId} style={labelStyle}>
                  {label}
                </label>
                {offer.key === 'hidden_words' ? (
                  <span className="muted" style={noteStyle}>{t('new_paper.hidden_always')}</span>
                ) : null}
              </li>
              {offer.key === 'parties' && value.picks.parties ? (
                <li style={{ listStyle: 'none' }}>
                  <div style={rolesStyle}>
                    <h3 style={{ margin: '0 0 4px', fontSize: '1rem', lineHeight: '24px' }}>{t('new_paper.roles_heading')}</h3>
                    <p className="muted" style={{ margin: '0 0 8px', fontSize: 'var(--small-text, 13px)', lineHeight: '20px' }}>
                      {t('new_paper.roles_intro')}
                    </p>
                    {parties.map((party) => {
                      const selectId = `${prefix}-role-${party.id}`;
                      // A stored role that was never chosen shows as none; a role chosen here overrides the stored one.
                      const chosen = Object.prototype.hasOwnProperty.call(value.roles, party.id)
                        ? (value.roles[party.id] ?? '')
                        : (party.roleChosen === false ? '' : party.role);
                      const roles = uniqueRoles(roleOptions, chosen === '' ? null : chosen);
                      return (
                        <div key={party.id} style={roleRowStyle}>
                          <label htmlFor={selectId} style={{ ...labelStyle, flex: '1 1 140px', marginBottom: 0 }}>
                            {party.name}
                          </label>
                          <select
                            id={selectId}
                            aria-label={t('new_paper.role_of', { name: party.name })}
                            style={{ ...controlStyle, flex: '1 1 160px', width: 'auto' }}
                            value={chosen}
                            onChange={(event) => setRole(party.id, event.target.value)}
                          >
                            <option value="">{t('new_paper.role_not_chosen')}</option>
                            {roles.map((role) => (
                              <option key={role} value={role}>
                                {t(`parties.role.${role}`)}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </li>
              ) : null}
              {offer.key === 'parties' && value.picks.parties ? (
                <li style={rowStyle}>
                  <input
                    id={confirmId}
                    type="checkbox"
                    style={boxStyle}
                    checked={value.rolesConfirmed}
                    onChange={(event) => {
                      onChange({ ...value, rolesConfirmed: event.target.checked });
                    }}
                  />
                  <label htmlFor={confirmId} style={labelStyle}>
                    {t('new_paper.roles_confirm')}
                  </label>
                  {showRolesRequired ? (
                    <p role="alert" style={{ ...alertStyle, flexBasis: '100%' }}>{t('new_paper.roles_required')}</p>
                  ) : null}
                </li>
              ) : null}
            </Fragment>
          );
        })}
      </ul>

    </section>
  );
};
