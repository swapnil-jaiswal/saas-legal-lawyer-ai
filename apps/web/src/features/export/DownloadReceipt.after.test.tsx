// After a download the receipt says how to refresh the page numbers in Word and offers the open draft tools.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DownloadReceipt } from './DownloadReceipt';

describe('the download receipt after a download', () => {
  it('says the Word F9 line beside Download started and draws the links it is handed', () => {
    render(<DownloadReceipt fileName="zorvan-quillfeather-petition.docx" at="2026-12-12T10:00:00.000Z"
      after={<button type="button">Hearing sheet</button>} />);
    const receipt = screen.getByRole('status');
    expect(receipt).toHaveTextContent('Download started. Look in Downloads.');
    expect(receipt).toHaveTextContent('In Word, press Ctrl+A, then F9 to update the page numbers.');
    expect(screen.getByRole('button', { name: 'Hearing sheet' })).toBeInTheDocument();
  });
});
