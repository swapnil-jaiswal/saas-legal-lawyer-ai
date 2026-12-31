// The vacate hint stands outside the document-type group so it never pushes the role confirmation under the
// Create row on a phone.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import type { DocTypeChoice } from '../../contractNext';
import { NewDraftForm } from './NewDraftForm';

const CHOICES: DocTypeChoice[] = [
  { id: 'petition', title: 'Writ petition', confirmed: true, family: 'petition' },
  { id: 'stay', title: 'Stay application', confirmed: true, family: 'application' },
  { id: 'misc_application', title: 'Miscellaneous application', confirmed: false, family: 'application' },
];

describe('NewDraftForm document-type hint', () => {
  it('shows the vacate hint outside the document-type group', () => {
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} />);
    const hint = screen.getByText(translate('en', 'stagesix_home.type.other_hint'));
    expect(hint.closest('fieldset')).toBeNull();
  });
});
