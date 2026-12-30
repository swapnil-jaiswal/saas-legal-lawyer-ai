// @vitest-environment jsdom
// The scans tool is fetched when it is opened. A leave asked from the menu while that fetch is still pending reaches
// the panel when it mounts: with nothing chosen yet there is nothing to lose, so it closes at once, and the tool
// chosen from the menu opens. Every name and number is invented.
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import { emptyMatter } from '@arzi/core/matterOps';
import { createExportDeps } from './exportDeps';
import { DraftToolPanel } from './DraftTools';

const t = (key: string, params?: Readonly<Record<string, string | number>>) => translate('en', key, params);
const steps = () => createExportDeps({ createUrl: () => '', click: () => undefined, revokeUrl: () => undefined });

afterEach(cleanup);

it('honours a leave asked while the lazy scans panel is still loading', async () => {
  const onClose = vi.fn();
  render(<DraftToolPanel t={t} tool="scans" matter={emptyMatter()} title="Invented writ" court="Invented Court" nextDate={null}
    orderNote="" annexureLabelOf={(k) => `Annexure ${k}`} draftInput={() => null} steps={steps()} savePdf={vi.fn()}
    onFieldValues={vi.fn()} asked={0} leaveScansAsked={1} onClose={onClose} />);
  // The chunk is still being fetched: the panel is not on the screen yet, and the leave has already been asked.
  expect(screen.queryByRole('heading', { name: t('scans.open') })).toBeNull();
  expect(onClose).not.toHaveBeenCalled();
  expect(await screen.findByRole('heading', { name: t('scans.open') })).toBeInTheDocument();
  await waitFor(() => { expect(onClose).toHaveBeenCalledTimes(1); });
  // With nothing chosen there is nothing to lose, so no question before leaving is put; a question would hold the leave.
  expect(screen.queryByText(t('scans.close_ask'))).toBeNull();
});
