// Admin page LATER item (12) the one dismissible announcement line, AL-2. Props in contractAdminLater.ts.
import { useState } from 'react';
import type { FC } from 'react';
import { announcementText } from '@arzi/core/announcement';
import { ANNOUNCEMENT_DISMISS_PREFIX } from '../contractAdminLater';
import type { AnnouncementLineProps } from '../contractAdminLater';

export const AnnouncementLine: FC<AnnouncementLineProps> = ({ announcement, accountKey, dismissLabel, storage }) => {
  const [dismissedId, setDismissedId] = useState<string | null>(null);

  // Nothing to say: no text, no read of storage, no request.
  if (announcement === undefined) return null;
  const text = announcementText(announcement.text);
  if (text === null || text === '') return null;
  if (dismissedId === announcement.id) return null;

  const key = ANNOUNCEMENT_DISMISS_PREFIX + encodeURIComponent(accountKey);
  if (storage !== undefined && storage !== null) {
    try {
      if (storage.getItem(key) === announcement.id) return null;
    } catch {
      // A browser that refuses storage remembers nothing: the line still shows and can be dismissed for this visit.
    }
  }

  const dismiss = (): void => {
    setDismissedId(announcement.id);
    if (storage === undefined || storage === null) return;
    try {
      storage.setItem(key, announcement.id);
    } catch {
      // Quota or private mode: the dismissal lasts for this page only.
    }
  };

  return (
    <div className="app-banner" role="status">
      <p style={{ margin: 0 }}>{text}</p>
      <button type="button" onClick={dismiss}>{dismissLabel}</button>
    </div>
  );
};
