// A hidden question of a document type is not listed among the labels the Export screen shows for the type.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { definitionFor } from '@arzi/core/buildDocument';
import { DocTypeLabels } from './DocTypeLabels';

const notice = definitionFor('notice_ni_138')!;

describe('the document type labels for a notice', () => {
  it('leaves out the hidden questions', () => {
    render(<DocTypeLabels definition={notice} />);
    expect(screen.getByText('The cheque number')).toBeInTheDocument();
    expect(screen.queryByText('How the notice is sent')).toBeNull();
    expect(screen.queryByText('The particulars of the cheque')).toBeNull();
  });
});
