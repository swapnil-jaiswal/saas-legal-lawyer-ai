// The receipt under the one Download: the file that was written, that it went to the browser's download folder and
// that nothing here filed it in court. Role "status" is polite, so it is read after the press without interrupting.
import type { CSSProperties, FC, ReactNode } from 'react';
import { useT } from '../../i18n/language';
import './checkDownload.css';

export interface DownloadReceiptProps {
  fileName: string;
  at: string;
  /** The switched-on draft tools, offered as links beside the Download started line. */
  after?: ReactNode;
}

const pageStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0 };

const lineStyle: CSSProperties = { ...pageStyle, margin: '0 0 6px', overflowWrap: 'anywhere' };

const fileStyle: CSSProperties = { ...lineStyle, fontWeight: 600 };

export const DownloadReceipt: FC<DownloadReceiptProps> = ({ fileName, at, after }) => {
  const t = useT();
  return (
    <div role="status" className="download-receipt" data-at={at}>
      <p className="figures" style={fileStyle}>{fileName}</p>
      <p style={lineStyle}>{t('stagesix_check.receipt.started')}</p>
      <p style={lineStyle}>{t('stagesix_check.receipt.f9')}</p>
      {after === undefined ? null : <div className="export-after-links" style={lineStyle}>{after}</div>}
      <p style={lineStyle}>{t('stagesix_check.receipt.word_steps')}</p>
      <p style={{ ...lineStyle, margin: 0 }}>{t('stagesix_check.receipt.not_filed')}</p>
    </div>
  );
};
