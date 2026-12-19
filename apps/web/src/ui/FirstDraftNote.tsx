// "Every output is a first draft…", shown once per stage instead of as a page footer (decision 6.15).
import { useT } from '../i18n/language';

export function FirstDraftNote() {
  const t = useT();
  return <p className="first-draft-note muted">{t('workspace.app.first_draft_note')}</p>;
}
