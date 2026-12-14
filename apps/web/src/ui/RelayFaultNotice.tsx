// N5: one failed relay call, told to the advocate in their own language: what happened, that their text is safe,
// whether the call counted, and what to do now. A Try again button is offered only when the fault says pressing again
// is worth it, and it is the only way the call is sent again: nothing here runs on a timer or on its own, so a paid
// call is never repeated without a press.
import type { CSSProperties, FC } from 'react';
import type { RelayFault } from '@arzi/core/relayFaults';
import { useT } from '../i18n/language';

const boxStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  margin: '0 0 12px',
  padding: 12,
  border: '1px solid #b00020',
  borderRadius: 8,
  background: '#fff5f5',
  color: '#3a0a10',
};

const lineStyle: CSSProperties = { margin: '0 0 8px', overflowWrap: 'anywhere' };

/** 44 px tall and wide enough for a thumb, as every target on a phone screen is. */
const buttonStyle: CSSProperties = { minHeight: 44, minWidth: 44, padding: '10px 16px', fontSize: 16 };

const quietStyle: CSSProperties = { ...lineStyle, margin: 0, fontSize: 14 };

export interface RelayFaultNoticeProps {
  fault: RelayFault;
  /** Pressing Try again. Omitted: no button is shown, and nothing is ever sent again by the notice itself. */
  onTryAgain?: () => void;
}

export const RelayFaultNotice: FC<RelayFaultNoticeProps> = ({ fault, onTryAgain }) => {
  const t = useT();
  // An answer that could not be used, or one that was cut off, can be asked for once more, like a timeout. Pressing
  // again is still the advocate's own choice: nothing here repeats a paid call by itself.
  const pressable = fault.retryable || fault.faultClass === 'bad_answer' || fault.faultClass === 'cut_off';
  const showButton = pressable && onTryAgain !== undefined;
  return (
    <div role="alert" style={boxStyle} data-code={fault.code} data-route={fault.route}>
      <p style={lineStyle}>{t(fault.keys.happened)}</p>
      <p style={lineStyle}>{t(fault.keys.safe)}</p>
      <p style={lineStyle}>{t(fault.keys.counted)}</p>
      <p style={lineStyle}>{t(fault.keys.now)}</p>
      {showButton ? (
        <button type="button" style={buttonStyle} onClick={onTryAgain}>{t(fault.keys.tryAgain)}</button>
      ) : null}
      {fault.retryable ? <p style={quietStyle}>{t(fault.keys.noAuto)}</p> : null}
    </div>
  );
};
