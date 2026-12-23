// The people of a case, those still to be checked first, with the way into each form. Controlled: it shows the people it
// is given and never reorders the prop itself.
import { useId } from 'react';
import { EmptyState } from '../../../ui/EmptyState';
import { Icon } from '../../../ui/Icon';
import type { NamesListProps, NamePerson } from './contract';
import './names.css';

export function NamesList({ t, people, onOpen }: NamesListProps) {
  const headingId = useId();
  const heading = t('case_names.list.heading');
  const heading3 = <h3 id={headingId} className="section-title">{heading}</h3>;

  if (people.length === 0) {
    return (
      <section className="case-names" aria-labelledby={headingId}>
        {heading3}
        <EmptyState text={t('case_names.list.empty')} />
      </section>
    );
  }

  const ordered: NamePerson[] = [
    ...people.filter((person) => !person.checked),
    ...people.filter((person) => person.checked),
  ];
  const doneCount = people.filter((person) => person.checked).length;
  const allDone = doneCount === people.length;

  return (
    <section className="case-names" aria-labelledby={headingId}>
      {heading3}
      <p>{t('case_names.list.help')}</p>
      <p>
        {allDone
          ? t('case_names.list.all_done')
          : t('case_names.list.progress', { done: doneCount, total: people.length })}
      </p>
      <ul className="case-names__list" aria-label={heading}>
        {ordered.map((person) => (
          <li key={person.id} className="case-names__item">
            <div className="case-names__row">
              <div>
                <strong>{person.name}</strong>
                {person.spellings.length > 0 ? <p>{person.spellings.join(', ')}</p> : null}
                <p style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Icon name={person.checked ? 'circle-check' : 'triangle-alert'} size={18} />
                  <span>{t(person.checked ? 'case_names.status.checked' : 'case_names.status.to_check')}</span>
                </p>
              </div>
              {person.checked ? (
                <button type="button" aria-label={t('case_names.change_of', { name: person.name })}
                  onClick={() => onOpen(person.id)}>
                  {t('case_names.change')}
                </button>
              ) : (
                <button type="button" aria-label={t('case_names.check_of', { name: person.name })}
                  onClick={() => onOpen(person.id)}>
                  {t('case_names.check')}
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
