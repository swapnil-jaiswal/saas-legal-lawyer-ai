// The result of the full final Word check: the banner of a file that is not this paper first and alone, then what
// the download record says, the count or the could-not lines, what was not compared and what was read, and every
// difference in the order of the comparison with nothing hidden, sorted or grouped.
import { useEffect, useRef, useState } from 'react';
import type { FC } from 'react';
import type { SinceDownload } from './fullCheckTypes';
import type { WordCompare, WordItem } from '@arzi/core/wordFull/types';
import type { T } from '../../contractNext';
import { kindText, markText, neighbourContext, placeText, sideTokens } from './fullCheckView';
import type { SideToken } from './fullCheckView';
import type { Side } from './fullCheckView';

export interface FullCheckResultProps {
  result: WordCompare;
  since: SinceDownload;
  t: T;
}

const SidePane: FC<{ item: WordItem; result: WordCompare; side: Side; t: T }> = ({ item, result, side, t }) => {
  const context = neighbourContext(result, item, side);
  const tokens = sideTokens(t, item, side);
  // The form of the automatic number (for example 1. or I.) when this side's pieces carry one.
  const numbering = (side === 'draft' ? item.draft : item.file)
    .map((piece) => piece.mark?.numbering?.form)
    .find((form) => form !== undefined && form !== '');
  return (
    <div className={`final-word__side final-word__side--${side}`}>
      <p className="final-word__sideLabel">{t(side === 'draft' ? 'final_word.full.old' : 'final_word.full.new')}</p>
      <p className="final-word__text">
        {context.before !== '' && <span className="final-word__context">{context.before}</span>}
        <span className={side === 'draft' ? 'final-word__removed' : 'final-word__added'}>
          {numbering !== undefined && <span className="final-word__marker">{numbering}</span>}
          {tokens.map((token: SideToken, at: number) => {
            if (token.role === 'note') {
              return <span key={at} className="final-word__pieceNote"> ({token.text}) </span>;
            }
            if (token.role === 'marker') {
              return <span key={at} className="final-word__marker">{token.text}</span>;
            }
            if (token.role === 'struck') return <span key={at} className="final-word__struck">{token.text}</span>;
            return <span key={at}>{token.text}</span>;
          })}
        </span>
        {context.after !== '' && <span className="final-word__context">{context.after}</span>}
      </p>
    </div>
  );
};

const ItemView: FC<{ item: WordItem; result: WordCompare; t: T }> = ({ item, result, t }) => {
  const kind = kindText(t, item);
  return (
    <>
      <p className="final-word__where">{placeText(t, item)}</p>
      {kind !== null && <p className="final-word__kind">{kind}</p>}
      {item.marks.length > 0 && (
        <p className="final-word__marks">
          {item.marks.map((mark) => <span key={mark} className="final-word__chip">{markText(t, mark)}</span>)}
        </p>
      )}
      <div className="final-word__sides">
        <SidePane item={item} result={result} side="draft" t={t} />
        <SidePane item={item} result={result} side="file" t={t} />
      </div>
    </>
  );
};

export const FullCheckResult: FC<FullCheckResultProps> = ({ result, since, t }) => {
  // A file that is not this paper shows its banner and its button alone until the advocate asks for the list.
  const [showAnyway, setShowAnyway] = useState(false);
  const [current, setCurrent] = useState(-1);
  const [live, setLive] = useState('');
  const itemRefs = useRef<(HTMLLIElement | null)[]>([]);
  const total = result.items.length;
  const shown = !result.unlike || showAnyway;

  const moveTo = (index: number): void => {
    if (total === 0) return;
    const at = ((index % total) + total) % total;
    const item = result.items[at];
    if (item === undefined) return;
    setCurrent(at);
    setLive(`${placeText(t, item)} · ${t('final_word.full.position', { i: at + 1, n: total })}`);
    const node = itemRefs.current[at];
    if (node !== null && node !== undefined) {
      node.focus();
      node.scrollIntoView?.({ block: 'center' });
    }
  };
  const moveToNow = useRef(moveTo);
  moveToNow.current = moveTo;
  const currentNow = useRef(current);
  currentNow.current = current;

  // N and P move to the next and the previous difference, unless the advocate is typing in a field.
  useEffect(() => {
    if (!shown) return undefined;
    const onKey = (event: KeyboardEvent): void => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target !== null) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return;
      }
      const key = event.key.toLowerCase();
      if (key === 'n') {
        event.preventDefault();
        moveToNow.current(currentNow.current + 1);
      } else if (key === 'p') {
        event.preventDefault();
        moveToNow.current(currentNow.current - 1);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); };
  }, [shown]);

  if (!shown) {
    return (
      <>
        <p role="alert" className="callout callout--danger">{t('final_word.full.unlike', { n: result.matchPercent })}</p>
        <button type="button" className="final-word__btn" onClick={() => setShowAnyway(true)}>
          {t('final_word.full.show_anyway')}
        </button>
      </>
    );
  }

  const small = result.items.filter((item) => item.marks.includes('small')).length;
  return (
    <>
      {since.kind === 'changed' && (
        <p className="muted final-word__since">{t('final_word.full.changed_since', { time: since.at })}</p>
      )}
      {since.kind === 'no_record' && <p className="muted final-word__since">{t('final_word.full.no_record')}</p>}
      {result.couldNot.length > 0 && (
        <div className="final-word__couldNot">
          {result.couldNot.map((entry, at) => (
            <p key={`${entry.side}-${entry.reason}-${at}`} className="final-word__couldNotLine">
              {t('final_word.full.could_not', {
                where: `${entry.where} ${t(entry.side === 'file' ? 'final_word.full.in_file' : 'final_word.full.in_draft')}`,
              })}
            </p>
          ))}
        </div>
      )}
      {result.state === 'none'
        ? <p className="final-word__count">{t('final_word.full.none')}</p>
        : <p className="final-word__count">{t('final_word.full.count', { n: total, s: small })}</p>}
      <p className="muted">{t('final_word.full.not_checked')}</p>
      <p className="muted">{t('final_word.full.moved')}</p>
      {result.notes.numberedParagraphs > 0 && (
        <p className="muted">{t('final_word.full.numbering', { n: result.notes.numberedParagraphs })}</p>
      )}
      {result.notes.oldFonts.map((font) => (
        <p key={`font-${font}`} className="muted">{t('final_word.full.old_font', { font })}</p>
      ))}
      {result.notes.calculatedFields > 0 && (
        <p className="muted">{t('final_word.full.calculated', { n: result.notes.calculatedFields })}</p>
      )}
      {result.notes.unusedParts.map((path) => (
        <p key={`unused-${path}`} className="muted">{t('final_word.full.unused', { path })}</p>
      ))}
      <details className="final-word__read">
        <summary>{t('final_word.full.read_title')}</summary>
        {result.notes.counts.map((entry, at) => (
          <p key={`count-${at}`} className="final-word__readLine">
            {t('final_word.full.read', {
              part: `${entry.path} ${t(entry.side === 'draft' ? 'final_word.full.in_draft' : 'final_word.full.in_file')}`,
              n: entry.count.total,
            })}
          </p>
        ))}
        <p className="final-word__readLine">{t('final_word.full.not_text', { list: result.notes.notText.join(', ') })}</p>
      </details>

      {total > 0 && (
        <div className="final-word__nav">
          <button type="button" className="final-word__btn" onClick={() => moveTo(current - 1)}>
            {t('final_word.full.previous')}
          </button>
          <button type="button" className="final-word__btn" onClick={() => moveTo(current + 1)}>
            {t('final_word.full.next')}
          </button>
        </div>
      )}
      {/* Always on the screen, so the place of the difference is spoken when the advocate moves to it. */}
      <p role="status" aria-live="polite" className="final-word__live">{live}</p>
      {total > 0 && (
        <ul className="final-word__list">
          {result.items.map((item, at) => (
            <li
              key={item.index}
              ref={(node) => { itemRefs.current[at] = node; }}
              tabIndex={-1}
              className="final-word__item"
            >
              <ItemView item={item} result={result} t={t} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
};
