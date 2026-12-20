// The document tab and the "Document type:" line of a draft after version 1: Hindi on a Hindi screen, and the English
// screen keeps the definition's own title.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { emptyMatter } from '@arzi/core/matterOps';
import type { UiLang } from '@arzi/core/signaturesNext';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const NOTICE = 'notice_tpa_106';
const NOTICE_TITLE = 'Notice under section 106 of the Transfer of Property Act';
const hi = (key: string) => translate('hi', key);

const mount = (uiLang: UiLang, docType: string = NOTICE) => {
  const { store } = fakeStore([record({ id: 'd1', title: 'Invented notice', docType }, { ...emptyMatter() })]);
  render(
    <MatterWorkspace draftId="d1" store={store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
      fetchImpl={vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch}
      now={() => NOW} newId={() => 'id-1'} onRelayCall={() => undefined} onClose={() => undefined} uiLang={uiLang} />,
  );
};

describe('document type names in the workspace', () => {
  it('shows the Hindi name on the document tab and beside Document type', async () => {
    mount('hi');
    await waitFor(() => expect(screen.getByRole('tab', { name: 'मसौदा' })).toBeTruthy());
    fireEvent.click(screen.getByRole('tab', { name: 'मसौदा' }));
    expect(await screen.findByRole('tab', { name: hi(`doctype.title.${NOTICE}`) })).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'जाँच और डाउनलोड' }));
    // The draft header names the type too, so the export panel is checked where the line lives.
    const exportPanel = document.getElementById('panel-check') as HTMLElement;
    expect(await within(exportPanel).findByText(hi(`doctype.title.${NOTICE}`))).toBeTruthy();
    expect(within(exportPanel).getByText(new RegExp(`^${hi('doctype.label')}:`))).toBeTruthy();
    cleanup();
  });

  it('shows the Hindi labels of the type’s questions, particulars and annexure on the Export screen', async () => {
    mount('hi', 'first_appeal');
    await waitFor(() => expect(screen.getByRole('tab', { name: 'मसौदा' })).toBeTruthy());
    fireEvent.click(screen.getByRole('tab', { name: 'जाँच और डाउनलोड' }));
    const exportPanel = document.getElementById('panel-check') as HTMLElement;
    for (const key of [
      'doctype.question.filed_under',
      'doctype.question.appeal_late',
      'doctype.field.court_fee',
      'doctype.annexure.impugned_decree',
    ]) {
      expect(await within(exportPanel).findByText(hi(key))).toBeTruthy();
    }
    expect(within(exportPanel).queryByText('Court fee paid on the memo of appeal')).toBeNull();
    cleanup();
  });

  it('leaves the English tab and line as they were', async () => {
    mount('en');
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Draft' })).toBeTruthy());
    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    expect(await screen.findByRole('tab', { name: NOTICE_TITLE })).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
    const exportPanel = document.getElementById('panel-check') as HTMLElement;
    expect(await within(exportPanel).findByText(NOTICE_TITLE)).toBeTruthy();
    expect(within(exportPanel).getByText(/^Document type:/)).toBeTruthy();
    cleanup();
  });
});
