import type { ContentContext } from '@/lib/content';
import { standaloneUrl } from '@/lib/live-preview';

export type LiveStatus = 'off' | 'waiting' | 'live' | 'unsupported';

const LABELS: Record<Exclude<LiveStatus, 'off'>, string> = {
  waiting: 'Waiting for the record…',
  live: 'Live · shows unsaved edits',
  unsupported: 'This editor does not send live data',
};

/** The kiosk's own toolbar while it runs as a DA Live extension. */
export default function EditorBar({ context, status, onShowRecord }: {
  context: ContentContext;
  status: LiveStatus;
  onShowRecord: () => void;
}) {
  if (status === 'off') return null;
  return (
    <header className="editor-bar" aria-label="Kiosk preview">
      <p className={`editor-bar-status ${status}`} role="status">
        <i aria-hidden="true" />
        {LABELS[status]}
      </p>
      <button type="button" onClick={onShowRecord} disabled={status !== 'live'}>Show record</button>
      <a href={standaloneUrl(context, window.location.href)} target="_blank" rel="noopener noreferrer">
        Open kiosk
        <span className="visually-hidden"> (opens in a new tab)</span>
      </a>
    </header>
  );
}
