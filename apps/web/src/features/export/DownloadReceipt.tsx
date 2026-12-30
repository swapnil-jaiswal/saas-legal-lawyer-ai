// The receipt under the one Download: the file that was written, that it went to the browser's download folder and
// that nothing here filed it in court. Role "status" is polite, so it is read after the press without interrupting.
import { useSyncExternalStore } from 'react';
import type { CSSProperties, FC, ReactNode } from 'react';
import { useT } from '../../i18n/language';
import { openDraftToolShortcut, registeredReceiptTools, subscribeDraftToolShortcuts, type ReceiptTool } from '../../app/draftToolShortcut';
import { readFinalWordSetting } from '../finalWord/finalWordSetting';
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

const linksStyle: CSSProperties = { ...pageStyle, display: 'flex', flexWrap: 'wrap', columnGap: 16, margin: '0 0 6px' };

const linkButtonStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'inline-block',
  maxWidth: '100%',
  minHeight: 44,
  padding: '8px 0',
  fontSize: 15,
  color: 'var(--accent)',
  background: 'transparent',
  border: 0,
  textDecoration: 'underline',
  textUnderlineOffset: '0.15em',
  textAlign: 'start',
  cursor: 'pointer',
};

const TOOL_KEY: Readonly<Record<ReceiptTool, string>> = {
  hearing_sheet: 'hearing_sheet.open',
  client_questions: 'client_questions.open',
  final_word: 'final_word.open',
};

export const DownloadReceipt: FC<DownloadReceiptProps> = ({ fileName, at, after }) => {
  const t = useT();
  const registered = useSyncExternalStore(subscribeDraftToolShortcuts, registeredReceiptTools, registeredReceiptTools);
  // The hearing sheet and the client questions are offered beside every download; only the Word check keeps to
  // its switch, and is offered when the build or the open workspace has it.
  const finalWordOn = (registered?.includes('final_word') ?? false) || readFinalWordSetting().enabled;
  const tools: ReceiptTool[] = [
    'hearing_sheet',
    'client_questions',
    ...(finalWordOn ? ['final_word' as const] : []),
  ];
  return (
    <div role="status" className="download-receipt" data-at={at}>
      <p className="figures" style={fileStyle}>{fileName}</p>
      <p style={lineStyle}>{t('stagesix_check.receipt.started')}</p>
      <p style={lineStyle}>{t('stagesix_check.receipt.f9')}</p>
      {after === undefined ? null : <div className="export-after-links" style={lineStyle}>{after}</div>}
      <p style={lineStyle}>{t('stagesix_check.receipt.word_steps')}</p>
      {tools.length === 0 ? null : (
        <p style={linksStyle}>
          {tools.map((tool) => (
            <button key={tool} type="button" className="btn-quiet" style={linkButtonStyle}
              onClick={() => { openDraftToolShortcut(tool); }}>
              {t(TOOL_KEY[tool])}
            </button>
          ))}
        </p>
      )}
      <p style={{ ...lineStyle, margin: 0 }}>{t('stagesix_check.receipt.not_filed')}</p>
    </div>
  );
};
