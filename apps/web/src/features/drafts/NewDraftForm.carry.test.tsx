// F1 "New paper from this case": the form with the optional carry prop. CarryList and carryChoice belong to another
// piece and are still stubs in the contracts commit, so this file mocks them the way the contract declares them.
// Names and titles are invented.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { newPaperWords } from '@arzi/core/i18n-areas/new_paper';
import type { CarryOffer } from '@arzi/core/newPaperTypes';
import type { DocTypeChoice } from '../../contractNext';
import type { CarryChoice, CarryListProps, NewDraftCarry } from '../../contractNewPaper';
import { NewDraftForm } from './NewDraftForm';

vi.mock('../newPaper/CarryList', async () => {
  const React = await import('react');
  const CarryList = (props: CarryListProps) => {
    const { t, value, onChange, showRolesRequired, roleOptions, parties } = props;
    const toggle = (key: 'parties' | 'facts'): void => {
      onChange({ ...value, picks: { ...value.picks, [key]: !value.picks[key] } });
    };
    return React.createElement(
      'div',
      { 'data-testid': 'carry-list' },
      React.createElement('input', {
        type: 'checkbox',
        'aria-label': t('new_paper.carry.parties'),
        checked: value.picks.parties,
        onChange: () => { toggle('parties'); },
      }),
      React.createElement('input', {
        type: 'checkbox',
        'aria-label': t('new_paper.carry.facts'),
        checked: value.picks.facts,
        onChange: () => { toggle('facts'); },
      }),
      React.createElement('span', { 'data-testid': 'role-options' }, roleOptions.join(',')),
      value.picks.parties
        ? parties.map((party) => React.createElement('select', {
            key: party.id,
            'aria-label': party.name,
            value: value.roles[party.id] ?? party.role ?? '',
            onChange: (event: { target: { value: string } }) => {
              onChange({
                ...value,
                roles: { ...value.roles, [party.id]: event.target.value === '' ? null : event.target.value as CarryListProps['roleOptions'][number] },
                rolesConfirmed: false,
              });
            },
          },
          React.createElement('option', { value: '' }, t('new_paper.role_not_chosen')),
          ...(party.role !== undefined && !roleOptions.includes(party.role)
            ? [party.role, ...roleOptions]
            : roleOptions
          ).map((role) => React.createElement('option', { key: role, value: role }, role))))
        : null,
      value.picks.parties
        ? React.createElement('label', null,
            React.createElement('input', {
              type: 'checkbox',
              'aria-label': t('new_paper.roles_confirm'),
              checked: value.rolesConfirmed,
              onChange: (event: { target: { checked: boolean } }) => {
                onChange({ ...value, rolesConfirmed: event.target.checked });
              },
            }),
            t('new_paper.roles_confirm'))
        : null,
      showRolesRequired && value.picks.parties && !value.rolesConfirmed
        ? React.createElement('p', { role: 'alert' }, t('new_paper.roles_required'))
        : null,
    );
  };
  return { CarryList };
});

vi.mock('../newPaper/carryChoice', () => ({
  firstCarryChoice: (offers: readonly CarryOffer[]): CarryChoice => {
    const picks: Record<string, boolean> = {};
    for (const offer of offers) {
      if (offer.key !== 'hidden_words') picks[offer.key] = offer.ticked;
    }
    return {
      picks: {
        parties: picks.parties ?? false,
        court: picks.court ?? false,
        case_number: picks.case_number ?? false,
        advocate: picks.advocate ?? false,
        facts: picks.facts ?? false,
        chronology: picks.chronology ?? false,
        impugned_order: picks.impugned_order ?? false,
        bare_facts: picks.bare_facts ?? false,
      },
      roles: {},
      rolesConfirmed: false,
    };
  },
  carryChoiceReady: (choice: CarryChoice): boolean => !choice.picks.parties || choice.rolesConfirmed,
}));

// F1-8 registered the new_paper area, so the form reads the catalogue's English words: look them up by key.
const w = (key: string): string => newPaperWords[key]?.en ?? key;

afterEach(cleanup);

const offer = (key: CarryOffer['key'], over: Partial<CarryOffer> = {}): CarryOffer =>
  ({ key, available: true, ticked: true, locked: false, count: 1, ...over });

const OFFERS: CarryOffer[] = [
  offer('parties', { count: 2 }),
  offer('court'),
  offer('case_number', { available: false, ticked: false, count: 0 }),
  offer('advocate'),
  offer('facts', { ticked: false }),
  offer('chronology', { ticked: false }),
  offer('impugned_order', { ticked: false }),
  offer('bare_facts', { ticked: false }),
  offer('hidden_words', { locked: true }),
];

const PARTIES: CarryListProps['parties'] = [
  { id: 'a', name: 'Zorvan Quillfeather', role: 'petitioner' },
  { id: 'b', name: 'Mirel Tandakar', role: 'respondent' },
];

const CHOICES: DocTypeChoice[] = [
  { id: 'petition', title: 'Writ petition', confirmed: true, family: 'petition' },
  { id: 'stay', title: 'Stay application', confirmed: true, family: 'application' },
  { id: 'misc_application', title: 'Miscellaneous application', confirmed: false, family: 'application' },
  { id: 'notice_tpa_106', title: 'Notice under section 106', confirmed: false, family: 'notice' },
];

const makeCarry = (over: Partial<NewDraftCarry> = {}): { carry: NewDraftCarry; onCreate: ReturnType<typeof vi.fn<NewDraftCarry['onCreate']>> } => {
  const onCreate = vi.fn<NewDraftCarry['onCreate']>();
  const carry: NewDraftCarry = {
    sourceTitle: 'Invented source case title',
    offers: OFFERS,
    parties: PARTIES,
    rolesFor: (docType) => (docType === 'stay'
      ? ['proforma_respondent', 'respondent', 'other_person']
      : ['petitioner', 'respondent', 'other_person']),
    busy: false,
    error: null,
    ...over,
    onCreate,
  };
  return { carry, onCreate };
};

const roleConfirm = (): HTMLInputElement => screen.getByLabelText(w('new_paper.roles_confirm')) as HTMLInputElement;

describe('NewDraftForm with carry', () => {
  it('starts with the source title and keeps the allowance note in sight', () => {
    const { carry } = makeCarry();
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} carry={carry} />);
    expect(screen.getByRole('textbox', { name: 'Case title' })).toHaveValue('Invented source case title');
    expect(screen.getByText(w('new_paper.allowance_note'))).toBeVisible();
  });

  it('selects the prefilled title when the title field takes focus, while the heading keeps focus on open', () => {
    const { carry } = makeCarry();
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} carry={carry} />);
    const title = screen.getByRole('textbox', { name: 'Case title' }) as HTMLInputElement;
    expect(title).toHaveValue('Invented source case title');
    // The heading keeps the first focus, so no phone keyboard opens on its own.
    expect(screen.getByRole('heading', { name: w('new_paper.heading') })).toHaveFocus();
    title.focus();
    expect(title.selectionStart).toBe(0);
    expect(title.selectionEnd).toBe('Invented source case title'.length);
  });

  it('keeps the action row in view at the foot of the new-paper sheet', () => {
    const { carry } = makeCarry();
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} carry={carry} />);
    const actions = screen.getByRole('button', { name: 'Create and open draft' }).parentElement as HTMLElement;
    expect(actions.style.position).toBe('sticky');
    expect(actions.style.bottom).toBe('0px');
  });

  it('keeps the form exactly as today without the prop', () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} />);
    expect(screen.getByRole('textbox', { name: 'Case title' })).toHaveValue('');
    expect(screen.queryByText(w('new_paper.allowance_note'))).toBeNull();
    expect(screen.queryByTestId('carry-list')).toBeNull();
  });

  it('resets ticks and roles on a paper type change and keeps the typed title', async () => {
    const { carry } = makeCarry();
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} carry={carry} />);
    const title = screen.getByRole('textbox', { name: 'Case title' });
    await userEvent.clear(title);
    await userEvent.type(title, 'Typed new title');
    await userEvent.click(screen.getByLabelText(w('new_paper.carry.facts')));
    expect((screen.getByLabelText(w('new_paper.carry.facts')) as HTMLInputElement).checked).toBe(true);
    await userEvent.selectOptions(screen.getByLabelText('Zorvan Quillfeather'), 'respondent');
    await userEvent.click(roleConfirm());
    expect(roleConfirm().checked).toBe(true);

    await userEvent.click(screen.getByRole('radio', { name: 'Stay application only' }));

    expect(screen.getByRole('textbox', { name: 'Case title' })).toHaveValue('Typed new title');
    expect((screen.getByLabelText(w('new_paper.carry.facts')) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByLabelText('Zorvan Quillfeather') as HTMLSelectElement).value).toBe('petitioner');
    expect(roleConfirm().checked).toBe(false);
    expect(screen.getByTestId('role-options').textContent).toBe('proforma_respondent,respondent,other_person');
  });

  it('refuses Create until the roles are confirmed while the parties are ticked', async () => {
    const { carry, onCreate } = makeCarry();
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} carry={carry} />);
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(w('new_paper.roles_required'));

    await userEvent.click(roleConfirm());
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(onCreate.mock.calls[0]?.[1].rolesConfirmed).toBe(true);
  });

  it('lets Create go on without the confirmation when the parties stay behind', async () => {
    const { carry, onCreate } = makeCarry();
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} carry={carry} />);
    await userEvent.click(screen.getByLabelText(w('new_paper.carry.parties')));
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(onCreate.mock.calls[0]?.[1].picks.parties).toBe(false);
  });

  it('hands over the picks, the roles and the new type court template choice', async () => {
    const { carry, onCreate } = makeCarry();
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} carry={carry} />);
    await userEvent.click(screen.getByLabelText(w('new_paper.carry.facts')));
    await userEvent.selectOptions(screen.getByLabelText('Zorvan Quillfeather'), 'respondent');
    await userEvent.click(roleConfirm());
    await userEvent.click(screen.getByRole('radio', { name: 'Delhi High Court' }));
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));

    expect(onCreate).toHaveBeenCalledTimes(1);
    const [form, choice] = onCreate.mock.calls[0]!;
    expect(form).toMatchObject({
      title: 'Invented source case title',
      paperSize: 'A4',
      docType: 'petition',
      draftLanguage: 'en',
      templateId: 'delhi-hc',
    });
    expect(choice).toEqual({
      picks: {
        parties: true,
        court: true,
        case_number: false,
        advocate: true,
        facts: true,
        chronology: false,
        impugned_order: false,
        bare_facts: false,
      },
      roles: { a: 'respondent' },
      rolesConfirmed: true,
    });
  });

  it('hands no court template id when the new type has no court choice', async () => {
    const { carry, onCreate } = makeCarry();
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} carry={carry} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Delhi High Court' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Other document types' }));
    await userEvent.selectOptions(screen.getByLabelText('Document type', { selector: 'select' }), 'notice_tpa_106');
    await userEvent.click(roleConfirm());
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));

    expect(onCreate).toHaveBeenCalledTimes(1);
    const [form] = onCreate.mock.calls[0]!;
    expect(form).toMatchObject({ docType: 'notice_tpa_106', title: 'Invented source case title' });
    expect(form).not.toHaveProperty('templateId');
  });

  it('disables Create while busy', () => {
    const { carry } = makeCarry({ busy: true });
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} carry={carry} />);
    expect(screen.getByRole('button', { name: 'Create and open draft' })).toBeDisabled();
  });

  it('ignores Cancel and Escape while Create is writing, so the stored draft is always opened', () => {
    const { carry } = makeCarry({ busy: true });
    const onClose = vi.fn();
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} carry={carry} onClose={onClose} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes with Escape when Create is not writing', () => {
    const { carry } = makeCarry();
    const onClose = vi.fn();
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} carry={carry} onClose={onClose} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows the new-paper heading, intro and carry heading, and the nothing-to-carry sentence', () => {
    const { carry } = makeCarry();
    const { rerender } = render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} carry={carry} />);
    expect(screen.getByRole('heading', { name: w('new_paper.heading') })).toBeVisible();
    expect(screen.getByText(w('new_paper.intro'))).toBeVisible();
    expect(screen.getByRole('heading', { name: w('new_paper.carry_heading') })).toBeVisible();
    rerender(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES}
      carry={{ ...carry, offers: OFFERS.map((one) => ({ ...one, available: false, ticked: false })) }} />);
    expect(screen.getByText(w('new_paper.nothing_to_carry'))).toBeVisible();
    expect(screen.queryByTestId('carry-list')).toBeNull();
  });

  it('keeps the typed text after a failure and shows the failure sentence', async () => {
    const { carry, onCreate } = makeCarry();
    const { rerender } = render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} carry={carry} />);
    const title = screen.getByRole('textbox', { name: 'Case title' });
    await userEvent.clear(title);
    await userEvent.type(title, 'Typed after failure');
    await userEvent.click(roleConfirm());
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledTimes(1);

    rerender(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} carry={{ ...carry, error: 'The paper was not created.' }} />);
    expect(screen.getByRole('textbox', { name: 'Case title' })).toHaveValue('Typed after failure');
    expect(screen.getByRole('alert')).toHaveTextContent('The paper was not created.');
  });

  it('reaches the tick list controls and Create with the keyboard alone', async () => {
    const { carry, onCreate } = makeCarry();
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} carry={carry} />);
    screen.getByRole('textbox', { name: 'Case title' }).focus();

    let reached = false;
    for (let step = 0; step < 20; step += 1) {
      await userEvent.tab();
      if (document.activeElement === roleConfirm()) {
        reached = true;
        break;
      }
    }
    expect(reached).toBe(true);
    await userEvent.keyboard(' ');
    expect(roleConfirm().checked).toBe(true);

    let reachedCreate = false;
    for (let step = 0; step < 20; step += 1) {
      await userEvent.tab();
      if (document.activeElement === screen.getByRole('button', { name: 'Create and open draft' })) {
        reachedCreate = true;
        break;
      }
    }
    expect(reachedCreate).toBe(true);
    await userEvent.keyboard('{Enter}');
    expect(onCreate).toHaveBeenCalledTimes(1);
  });
});