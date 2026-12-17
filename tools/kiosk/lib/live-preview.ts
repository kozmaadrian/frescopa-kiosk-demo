/**
 * The kiosk as a DA Live extension (pure, unit-tested). DA Live loads configured extensions in an
 * iframe and hands each one a MessagePort in its `ready` handshake. The form editor advertises
 * `capabilities.liveData`; after `subscribeLiveData` it pushes the edited document's data on
 * every change, unsaved edits included. This is the plain contract, so the kiosk needs nothing
 * from DA Live's code: the SDK's `actions.subscribeLiveData` wraps the same messages.
 *
 * The handshake also carries the user's IMS token. The kiosk only reads public content, so it
 * never keeps it.
 */
import { contentContext, isObject, type ContentContext } from './content';

export const EDITOR_ORIGINS = ['https://da.live'];

export interface Editor {
  origin: string;
  port: MessagePort;
  context: ContentContext;
  liveData: boolean;
}

export interface LiveData {
  path: string;
  schemaName: string | null;
  data: Record<string, unknown> | null;
}

/** The kiosk context for the document open in the editor: its site, preview tier, and record. */
export function editorContext(project: unknown): ContentContext | null {
  if (!isObject(project)) return null;
  const { org, site, repo, path } = project;
  if (typeof org !== 'string' || typeof path !== 'string') return null;
  const params = new URLSearchParams({
    org, site: typeof site === 'string' ? site : String(repo ?? ''), tier: 'preview', delivery: 'eds', product: path,
  });
  try {
    const context = contentContext(`?${params}`);
    return context.path ? context : null;
  } catch {
    return null;
  }
}

/**
 * Waits for DA Live's `ready` handshake from the parent window. Resolves null when the kiosk is
 * not framed, or no trusted editor connects in time; the kiosk then runs standalone.
 */
export function waitForEditor(timeout = 5000): Promise<Editor | null> {
  if (window.parent === window) return Promise.resolve(null);
  return new Promise((resolve) => {
    const done = (editor: Editor | null) => {
      clearTimeout(timer);
      window.removeEventListener('message', receive);
      resolve(editor);
    };
    const receive = (event: MessageEvent) => {
      if (event.source !== window.parent || !EDITOR_ORIGINS.includes(event.origin)) return;
      const message = event.data;
      const [port] = event.ports ?? [];
      if (!isObject(message) || message.ready !== true || !port) return;
      const context = editorContext(message.context ?? message.project);
      if (!context) {
        port.close();
        return;
      }
      const capabilities = isObject(message.capabilities) ? message.capabilities : {};
      done({ origin: event.origin, port, context, liveData: capabilities.liveData === 1 });
    };
    const timer = setTimeout(() => done(null), timeout);
    window.addEventListener('message', receive);
  });
}

export function toLiveData(message: unknown, path: string): LiveData | null {
  if (!isObject(message) || message.action !== 'liveData' || message.path !== path) return null;
  const { schemaName, data } = message;
  if (schemaName !== null && typeof schemaName !== 'string') return null;
  if (data !== null && !isObject(data)) return null;
  return { path, schemaName, data };
}

/** Subscribes to the editor's live data for the kiosk's record; returns the unsubscribe. */
export function subscribeLiveData(editor: Editor, onData: (data: LiveData) => void): () => void {
  if (!editor.liveData) return () => {};
  const { port, context } = editor;
  const receive = ({ data }: MessageEvent) => {
    const live = toLiveData(data, context.path);
    if (live) onData(live);
  };
  port.addEventListener('message', receive);
  port.start();
  port.postMessage({ action: 'subscribeLiveData' });
  return () => {
    port.removeEventListener('message', receive);
    try {
      port.postMessage({ action: 'unsubscribeLiveData' });
    } catch {
      // The editor may already have closed the port.
    }
  };
}

/** The same record in the standalone kiosk, for opening outside the editor. */
export function standaloneUrl(context: ContentContext, base: string): string {
  const url = new URL('/', base);
  url.search = new URLSearchParams({
    org: context.org, site: context.site, tier: context.tier, product: context.path,
  }).toString();
  return url.toString();
}
