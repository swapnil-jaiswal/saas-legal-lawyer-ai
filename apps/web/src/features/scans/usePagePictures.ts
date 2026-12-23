// The pictures of the pages, drawn one at a time so a phone never draws many at once. A change of edits or colour asks
// for a new picture; an answer that came for older edits is dropped, and nothing is set once the panel is gone.
import { useEffect, useRef, useState } from 'react';
import type { PageEdits, ScanColour, ScanPage } from '@arzi/core/scans/contract';
import type { PagePicture } from '../../scans/contractScans';

export type PictureView = { status: 'wait' } | { status: 'ready'; address: string } | { status: 'failed' };

export interface PictureJob { page: ScanPage; edits: PageEdits }

interface Want { key: string; page: ScanPage; edits: PageEdits; colour: ScanColour }

const WAIT: PictureView = { status: 'wait' };

/** What a picture is drawn from: the edits and the colour. A moved page keeps its key, so it is not drawn again. */
export const pictureKey = (edits: PageEdits, colour: ScanColour): string => `${colour}|${JSON.stringify(edits)}`;

/** The picture of each page, by page id, for the edits and colour it is wanted with now. */
export const usePagePictures = (jobs: readonly PictureJob[], colour: ScanColour, picture: PagePicture): Record<string, PictureView> => {
  const [shown, setShown] = useState<Record<string, { key: string; view: PictureView }>>({});
  const live = useRef(false);
  const wanted = useRef(new Map<string, Want>());
  const drawn = useRef(new Map<string, string>());
  const drawing = useRef(false);
  const pictureRef = useRef(picture);

  useEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);

  useEffect(() => {
    pictureRef.current = picture;
    const ids = new Set<string>();
    for (const job of jobs) {
      const id = job.page.id;
      const key = pictureKey(job.edits, colour);
      ids.add(id);
      if (wanted.current.get(id)?.key !== key) wanted.current.set(id, { key, page: job.page, edits: job.edits, colour });
    }
    for (const id of [...wanted.current.keys()]) {
      if (!ids.has(id)) wanted.current.delete(id);
    }
    // The picture of a page that is no longer on the list is let go, and is drawn afresh if the page is put back.
    for (const id of [...drawn.current.keys()]) {
      if (!ids.has(id)) drawn.current.delete(id);
    }
    setShown((prev) => {
      const kept = Object.keys(prev).filter((id) => ids.has(id));
      if (kept.length === Object.keys(prev).length) return prev;
      const next: typeof prev = {};
      for (const id of kept) next[id] = prev[id]!;
      return next;
    });
    const drain = async (): Promise<void> => {
      if (drawing.current) return;
      drawing.current = true;
      try {
        for (;;) {
          if (!live.current) break;
          let next: [string, Want] | undefined;
          for (const entry of wanted.current) {
            if (drawn.current.get(entry[0]) !== entry[1].key) { next = entry; break; }
          }
          if (!next) break;
          const [id, want] = next;
          let view: PictureView;
          try {
            const address = await Promise.resolve().then(() => pictureRef.current(want.page, want.edits, want.colour));
            view = { status: 'ready', address };
          } catch {
            view = { status: 'failed' };
          }
          if (!live.current) break;
          // Something else is wanted now: the answer is dropped and the loop draws the newest edits.
          if (wanted.current.get(id)?.key !== want.key) continue;
          drawn.current.set(id, want.key);
          setShown((prev) => ({ ...prev, [id]: { key: want.key, view } }));
        }
      } finally {
        drawing.current = false;
      }
    };
    void drain();
  }, [jobs, colour, picture]);

  const views: Record<string, PictureView> = {};
  for (const job of jobs) {
    const now = shown[job.page.id];
    views[job.page.id] = now && now.key === pictureKey(job.edits, colour) ? now.view : WAIT;
  }
  return views;
};
