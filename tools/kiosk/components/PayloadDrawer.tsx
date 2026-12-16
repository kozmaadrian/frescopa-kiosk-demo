import type { Menu, MenuItem } from '@/lib/types';
import type { A2uiMessage } from '@/lib/a2ui';
import type { Screens } from '@/lib/screens';

export interface A2uiLogEntry { surfaceId: string; at: number; message: A2uiMessage }

export default function PayloadDrawer({ menu, item, tier, a2ui, onClose }: {
  menu: Menu; item?: MenuItem; tier: string; onClose: () => void;
  a2ui?: { log: A2uiLogEntry[]; screens: Screens | null };
}) {
  return (
    <aside className="payload" aria-label="Content payload">
      <header className="payload-head">
        <div>
          <h3>SC content and demo catalogue</h3>
          <p className="payload-sub">
            {tier} content from the selected external SC site. Commerce values are bundled snapshots,
            not live prices or availability. Orders, payment and AI services are not connected.
          </p>
        </div>
        <button type="button" className="ghost" onClick={onClose}>Close</button>
      </header>
      <div className="payload-grid">
        <section className="src aem">
          <div className="src-head"><strong>Current rendered item, including unsaved edits</strong></div>
          <code className="src-url">{menu.source.aemEndpoint}</code>
          <pre>{JSON.stringify(item ?? menu.items[0] ?? null, null, 2)}</pre>
        </section>
        {a2ui && (
          <section className="src a2ui">
            <div className="src-head"><strong>A2UI screen messages</strong></div>
            <pre>{JSON.stringify(a2ui, null, 2)}</pre>
          </section>
        )}
      </div>
    </aside>
  );
}
