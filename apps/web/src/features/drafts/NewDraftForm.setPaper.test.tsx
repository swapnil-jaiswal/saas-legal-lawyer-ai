// Piece FX5: the paper control of the new draft form starts on the paper of the default page set of the chosen
// document type and moves with the type until the advocate picks a paper. A paper the advocate picks wins over the set
// and is handed on as that draft's own paper. A set that prints on its own size is said in plain words, with that
// size, beside the list of papers, because no radio in the list can stand for it.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate } from '@arzi/core/i18n';
import type { DocTypeChoice } from '../../contractNext';
import type { NewDraftSetPaper } from '../../contract';
import { NewDraftForm } from './NewDraftForm';

const CHOICES: DocTypeChoice[] = [
  { id: 'petition', title: 'Writ petition', confirmed: true, family: 'petition' },
  { id: 'stay', title: 'Stay application', confirmed: true, family: 'application' },
];

const LEGAL_SET: NewDraftSetPaper = { paper: { size: 'legal' }, setName: 'Invented Forum Pages' };
const A4_SET: NewDraftSetPaper = { paper: { size: 'A4' }, setName: 'Invented Sessions Pages' };
const CUSTOM_SET: NewDraftSetPaper = {
  paper: { size: 'custom', widthMm: 203, heightMm: 330 },
  setName: 'Invented Custom Pages',
};

/** The paper of each type's default set, the way the workspace asks the form for it. */
const papersByType =
  (papers: Record<string, NewDraftSetPaper | undefined>) =>
  (docType: string | undefined): NewDraftSetPaper | null =>
    docType === undefined ? null : (papers[docType] ?? null);

const customWords = (lang: 'en' | 'hi'): string =>
  translate(lang, 'drafts.form.set_custom_paper', { set: 'Invented Custom Pages', width: 203, height: 330 });

// Item 12 of the phone review: "More choices" starts closed, so the paper and draft language radios are opened
// before a test reads or picks one, as an advocate does.
const openMore = async (): Promise<void> => {
  await userEvent.click(screen.getByRole('button', { name: 'More choices' }));
};

describe('NewDraftForm and the paper of the default set', () => {
  it('starts on the paper of the default set of the type and moves with the type', async () => {
    render(
      <NewDraftForm
        onCreate={vi.fn()}
        docTypeChoices={CHOICES}
        setPaperFor={papersByType({ petition: LEGAL_SET, stay: A4_SET })}
      />,
    );

    await openMore();
    expect(screen.getByRole('radio', { name: 'Legal (F.S.)' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'A4' })).not.toBeChecked();

    await userEvent.click(screen.getByRole('radio', { name: 'Stay application only' }));
    expect(screen.getByRole('radio', { name: 'A4' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Legal (F.S.)' })).not.toBeChecked();

    await userEvent.click(screen.getByRole('radio', { name: 'Writ petition' }));
    expect(screen.getByRole('radio', { name: 'Legal (F.S.)' })).toBeChecked();
  });

  it('takes the paper of the set when the advocate picks none', async () => {
    const onCreate = vi.fn();
    render(
      <NewDraftForm
        onCreate={onCreate}
        docTypeChoices={CHOICES}
        setPaperFor={papersByType({ petition: LEGAL_SET })}
      />,
    );
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented legal writ');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));

    expect(onCreate).toHaveBeenCalledWith({ title: 'Invented legal writ', paperSize: 'legal', docType: 'petition', draftLanguage: 'en' });
    expect(onCreate.mock.calls[0]?.[0]).not.toHaveProperty('ownPaper');
  });

  it('hands the paper the advocate picks, which wins over the set', async () => {
    const onCreate = vi.fn();
    render(
      <NewDraftForm
        onCreate={onCreate}
        docTypeChoices={CHOICES}
        setPaperFor={papersByType({ petition: LEGAL_SET })}
      />,
    );
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented writ on A4');
    await openMore();
    await userEvent.click(screen.getByRole('radio', { name: 'A4' }));
    expect(screen.getByRole('radio', { name: 'A4' })).toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));

    expect(onCreate).toHaveBeenCalledWith({
      title: 'Invented writ on A4',
      paperSize: 'A4',
      ownPaper: 'A4',
      docType: 'petition',
      draftLanguage: 'en',
    });
  });

  it('keeps the paper the advocate picked when the document type changes', async () => {
    render(
      <NewDraftForm
        onCreate={vi.fn()}
        docTypeChoices={CHOICES}
        setPaperFor={papersByType({ petition: LEGAL_SET, stay: LEGAL_SET })}
      />,
    );
    await openMore();
    await userEvent.click(screen.getByRole('radio', { name: 'A4' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Stay application only' }));

    expect(screen.getByRole('radio', { name: 'A4' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Legal (F.S.)' })).not.toBeChecked();
  });

  it('names a set that prints on its own size in words, with the size, beside the list', async () => {
    const onCreate = vi.fn();
    render(
      <NewDraftForm
        onCreate={onCreate}
        docTypeChoices={CHOICES}
        setPaperFor={papersByType({ petition: CUSTOM_SET })}
      />,
    );

    expect(screen.getByText(customWords('en'))).toBeInTheDocument();
    // No paper of the list is what the set prints on, so none of them is shown as chosen.
    await openMore();
    expect(screen.getByRole('radio', { name: 'A4' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Legal (F.S.)' })).not.toBeChecked();

    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented custom writ');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));

    // Nothing was picked: the draft keeps the set's own paper, and the form names no paper of its own.
    expect(onCreate).toHaveBeenCalledWith({ title: 'Invented custom writ', paperSize: 'legal', docType: 'petition', draftLanguage: 'en' });
    expect(onCreate.mock.calls[0]?.[0]).not.toHaveProperty('ownPaper');
  });

  it('takes the paper the advocate picks over a set that prints on its own size', async () => {
    const onCreate = vi.fn();
    render(
      <NewDraftForm
        onCreate={onCreate}
        docTypeChoices={CHOICES}
        setPaperFor={papersByType({ petition: CUSTOM_SET })}
      />,
    );
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented custom writ on legal');
    await openMore();
    await userEvent.click(screen.getByRole('radio', { name: 'Legal (F.S.)' }));
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));

    expect(onCreate).toHaveBeenCalledWith({
      title: 'Invented custom writ on legal',
      paperSize: 'legal',
      ownPaper: 'legal',
      docType: 'petition',
      draftLanguage: 'en',
    });
  });

  it('says the set and its own size in Hindi when the catalogue is bound to Hindi', () => {
    const hi = (key: string, params?: Record<string, string | number>): string => translate('hi', key, params);
    render(
      <NewDraftForm
        onCreate={vi.fn()}
        docTypeChoices={CHOICES}
        setPaperFor={papersByType({ petition: CUSTOM_SET })}
        t={hi}
      />,
    );
    expect(screen.getByText(customWords('hi'))).toBeInTheDocument();
  });

  it('keeps the standard paper when the type has no default set', async () => {
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} setPaperFor={papersByType({})} />);
    await openMore();
    expect(screen.getByRole('radio', { name: 'Legal (F.S.)' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'A4' })).not.toBeChecked();
  });
});
