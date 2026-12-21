// The cost notice shown before a document of more than 50 pages is read. Presentational: every fact arrives as a
// prop. The page count and the file name (as plain text), what reading is expected to cost against what is left,
// and two choices. Money is whole micro-USD, shown in dollars with two decimals; an estimate is rounded up to the
// next 10 cents and never shown as 0. Escape cancels, focus stays inside and goes back where it was, and a second
// click while one answer is on its way calls nothing.
import { useEffect, useId, useRef, type FC } from 'react';
import { useT } from '../i18n/language';
import './CostNotice.css';

export interface CostNoticeProps {
  pages: number;
  estimateMicroUsd: number | null;
  leftMicroUsd: number | null;
  allowanceMicroUsd: number | null;
  fileName: string;
  onGoOn(): void;
  onCancel(): void;
}

const DASH = '—';
const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]';

const focusableIn = (root: HTMLElement): HTMLElement[] =>
  Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((element) =>
    element.tabIndex >= 0 && !element.hasAttribute('disabled') && element.closest('[hidden]') === null);

const pad2 = (value: bigint): string => value.toString().padStart(2, '0');

/** Money as dollars with two decimals, or a dash for a missing or unusable amount. Never NaN or a minus sign. */
const moneyText = (micro: number | null): string => {
  if (micro === null || !Number.isFinite(micro) || micro < 0) return DASH;
  const whole = BigInt(Math.round(micro));
  const cents = (whole + 5000n) / 10000n;
  return `$${(cents / 100n).toString()}.${pad2(cents % 100n)}`;
};

/** An estimate rounded up to the next 10 cents, and never shown as 0 (the smallest it shows is $0.10). */
const estimateText = (micro: number | null): string | null => {
  if (micro === null || !Number.isFinite(micro) || micro < 0) return null;
  const whole = BigInt(Math.round(micro));
  let steps = (whole + 99_999n) / 100_000n;
  if (steps < 1n) steps = 1n;
  const cents = steps * 10n;
  return `$${(cents / 100n).toString()}.${pad2(cents % 100n)}`;
};

/** A document needs the notice when it has more than 50 pages. */
export const needsCostNotice = (pages: number): boolean => pages > 50;

interface DialogProps extends CostNoticeProps {
  left: number | null;
}

const CostNoticeDialog: FC<DialogProps> = ({
  pages,
  estimateMicroUsd,
  left,
  fileName,
  onGoOn,
  onCancel,
}) => {
  const t = useT();
  const titleId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;
  const answeredRef = useRef(false);

  // Focus starts on the heading, the page behind is out of reach, and both are undone when the notice closes:
  // the focus goes back where it was.
  useEffect(() => {
    const opener = document.activeElement;
    const root = rootRef.current;
    const changed: HTMLElement[] = [];
    if (root !== null) {
      let node: HTMLElement | null = root;
      while (node !== null && node !== document.body && node.parentElement !== null) {
        const parent: HTMLElement = node.parentElement;
        for (const sibling of Array.from(parent.children)) {
          if (sibling === node || !(sibling instanceof HTMLElement)) continue;
          if (sibling.hasAttribute('aria-live')) continue;
          if (!sibling.hasAttribute('inert')) {
            sibling.setAttribute('inert', '');
            changed.push(sibling);
          }
        }
        node = parent;
      }
    }
    titleRef.current?.focus();
    return () => {
      for (const element of changed) element.removeAttribute('inert');
      if (opener instanceof HTMLElement && opener.isConnected && opener !== document.body) opener.focus();
    };
  }, []);

  // Escape cancels (never during IME composition); Tab stays inside the card.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const card = cardRef.current;
      if (card === null) return;
      if (event.key === 'Escape') {
        if (event.isComposing || event.keyCode === 229) return;
        event.preventDefault();
        if (answeredRef.current) return;
        answeredRef.current = true;
        cancelRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusableIn(card);
      if (items.length === 0) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const active = document.activeElement;
      const inside = active instanceof HTMLElement && card.contains(active);
      if (!inside) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && (active === first || active === titleRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); };
  }, []);

  const goOn = (): void => {
    if (answeredRef.current) return;
    answeredRef.current = true;
    onGoOn();
  };

  const cancel = (): void => {
    if (answeredRef.current) return;
    answeredRef.current = true;
    onCancel();
  };

  const estimate = estimateText(estimateMicroUsd);
  const leftText = moneyText(left);
  const tooMuch = estimateMicroUsd !== null && left !== null
    && Number.isFinite(estimateMicroUsd) && estimateMicroUsd >= 0 && estimateMicroUsd > left;

  return (
    <div
      className="cost-notice"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      ref={rootRef}
    >
      <div className="cost-notice__backdrop" aria-hidden="true" />
      <div className="cost-notice__card" ref={cardRef}>
        <h2 id={titleId} ref={titleRef} tabIndex={-1} className="cost-notice__title">
          {t('allowance.cost_title', { pages })}
        </h2>
        <p className="cost-notice__file">{fileName}</p>
        <p className="cost-notice__line">
          {estimate !== null
            ? (left !== null
              ? t('allowance.cost_about', { estimate, left: leftText })
              : t('allowance.cost_no_limit', { estimate }))
            : t('allowance.cost_unknown')}
        </p>
        {tooMuch ? (
          <p className="cost-notice__warn" role="status">{t('allowance.cost_too_much')}</p>
        ) : null}
        <p className="cost-notice__line">{t('allowance.cost_check')}</p>
        <div className="cost-notice__actions">
          <button type="button" className="cost-notice__button" onClick={cancel}>
            {t('allowance.cost_choose_another')}
          </button>
          <button type="button" className="cost-notice__button cost-notice__button--primary" onClick={goOn}>
            {t('allowance.cost_read')}
          </button>
        </div>
      </div>
    </div>
  );
};

export const CostNotice: FC<CostNoticeProps> = (props) => {
  if (!needsCostNotice(props.pages)) return null;
  // The whole allowance is never shown as what is left: some of it may be spent already.
  return <CostNoticeDialog {...props} left={props.leftMicroUsd} />;
};
