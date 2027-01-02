// The Draft all panel: the requests as they stand now, one per section, the count line, progress, and the Stop, Go on
// and Cancel presses. It reads the module store the drafting hook publishes to.
import { useEffect, useId, useRef, useSyncExternalStore } from 'react';
import type { CSSProperties } from 'react';
import { useT } from '../../i18n/language';
import { draftAllActions, getDraftAll, subscribeDraftAll } from '../../app/draftAllStore';
import type { DraftAllItem } from '../../app/draftAllStore';
import { CheckedTick } from '../matter/CheckedTick';
import { SentContent } from './SentContent';

const panelStyle: CSSProperties = { border: '1px solid var(--line, #ccc)', borderRadius: 8, padding: 12,
  margin: '0 0 12px', display: 'grid', gap: 8, minWidth: 0 };
const listStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8, minWidth: 0 };
const itemStyle: CSSProperties = { display: 'grid', gap: 4, minWidth: 0 };
// Each request in readable words, as the single section's sheet shows it, with the exact body behind its fold.
const bodyStyle: CSSProperties = { margin: 0, padding: 8, background: 'var(--surface-2, #f5f5f5)', borderRadius: 6,
  maxHeight: 320, overflow: 'auto', minWidth: 0, maxWidth: '100%' };
const rowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' };
const noteStyle: CSSProperties = { margin: 0, fontSize: 'var(--small-text, 13px)', color: 'var(--muted, #555)' };
const warnListStyle: CSSProperties = { margin: 0, paddingLeft: 20, fontSize: 'var(--small-text, 13px)',
  color: 'var(--warn)', overflowWrap: 'anywhere' };

const DraftAllTick = ({ item, t, disabled, reason }: { item: DraftAllItem;
  t: (key: string) => string; disabled: boolean; reason: string | null }) => {
  const reasonId = useId();
  const host = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const input = host.current?.querySelector('input[type="checkbox"]');
    if (input === null || input === undefined) return;
    const base = (input.getAttribute('aria-describedby') ?? '').split(' ').filter((id) => id !== reasonId);
    if (reason !== null) base.push(reasonId);
    input.setAttribute('aria-describedby', base.filter((id) => id !== '').join(' '));
  });
  return (
    <div ref={host}>
      <CheckedTick disabled={disabled} state={{ needed: true, checked: item.ticked, waits: !item.ticked,
        set: (next) => draftAllActions.setTicked(item.sectionId, next) }} t={t} />
      {reason === null ? null : <p id={reasonId} style={noteStyle}>{reason}</p>}
    </div>
  );
};

export const DraftAllPanel = () => {
  const t = useT();
  const view = useSyncExternalStore(subscribeDraftAll, getDraftAll, getDraftAll);
  if (view.phase === 'idle' && view.message === null) return null;
  const running = view.phase === 'running';
  const showList = view.phase === 'preview' || running || view.phase === 'paused' || view.phase === 'stopped';
  const tickReason = view.phase === 'running' ? t('sections.draft_all.tick_running')
    : view.phase === 'paused' || view.phase === 'stopped' ? t('sections.draft_all.tick_paused') : null;
  return (
    <section aria-label={t('sections.draft_all.title')} style={panelStyle}>
      <h2 style={{ margin: 0, fontSize: '1rem' }}>{t('sections.draft_all.title')}</h2>
      {/* With nothing to draft the reason stands alone, never a count of 0. */}
      {view.total > 0 ? <p style={{ margin: 0 }}>{t('sections.draft_all.sum', { count: view.total })}</p> : null}
      {view.total > 0 ? (
        <p style={{ margin: 0 }}>{t('sections.draft_all.progress', { done: view.done, total: view.total })}</p>
      ) : null}
      {showList ? (
        <p style={noteStyle}>{t('sections.draft_all.preview_note')}</p>
      ) : null}
      {view.message === null ? null : <p role="status" style={{ margin: 0 }}>{view.message}</p>}
      {showList && view.items.length > 0 ? (
        <ul style={listStyle}>
          {view.items.map((item) => (
            <li key={item.sectionId} style={itemStyle} data-draft-all-item={item.sectionId}>
              <strong>{item.title}</strong>
              <div style={bodyStyle}><SentContent json={item.json} /></div>
              {item.note === null ? null : <p style={noteStyle}>{item.note}</p>}
              {item.check ? (
                <>
                  <ul aria-label={t('sections.draft_all.warnings_label')} style={warnListStyle}>
                    {item.warnings.map((warning, at) => <li key={`${item.sectionId}-${at}`}>{warning}</li>)}
                  </ul>
                  <DraftAllTick item={item} t={t} disabled={view.phase !== 'preview'} reason={tickReason} />
                </>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <div style={rowStyle}>
        {view.phase === 'preview' && !view.blocked ? (
          <button type="button" onClick={() => draftAllActions.confirm()}>{t('sections.draft_all.confirm')}</button>
        ) : null}
        {running ? (
          <button type="button" onClick={() => draftAllActions.stop()}>{t('sections.draft_all.stop')}</button>
        ) : null}
        {view.askJudgments && !running ? (
          <>
            <button type="button" onClick={() => draftAllActions.addJudgments()}>
              {t('sections.draft_all.add_judgments')}
            </button>
            <button type="button" onClick={() => draftAllActions.withoutJudgments()}>
              {t('sections.draft_all.without_judgments')}
            </button>
          </>
        ) : null}
        {view.canGoOn && !running ? (
          <button type="button" onClick={() => draftAllActions.goOn()}>{t('sections.draft_all.go_on')}</button>
        ) : null}
        {view.next !== null && !running ? (
          <button type="button" onClick={() => draftAllActions.previewSection(view.next!.sectionId)}>
            {t('sections.draft_all.next_section', { section: view.next.title })}
          </button>
        ) : null}
        {!running ? (
          <button type="button" onClick={() => draftAllActions.cancel()}>{t('sections.cancel')}</button>
        ) : null}
      </div>
    </section>
  );
};
