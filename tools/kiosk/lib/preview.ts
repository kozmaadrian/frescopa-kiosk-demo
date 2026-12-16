import { isObject, type ContentContext } from './content';

const ORIGINS = [
  'https://da.live',
  'https://main--sc-studio--aemxsc.aem.live',
  'https://main--sc-studio--aemxsc.aem.page',
  'https://sc-studio--aem-apps--adobe-rnd.aem.live',
];

export function trustedOrigin(origin: string): boolean {
  if (origin === 'null') return false;
  try {
    if ('Origin' in globalThis) {
      const api = (globalThis as typeof globalThis & {
        Origin: { from: (url: string) => { isSameOrigin: (other: unknown) => boolean } };
      }).Origin;
      return ORIGINS.some((allowed) => api.from(origin).isSameOrigin(api.from(allowed)));
    }
    return ORIGINS.includes(new URL(origin).origin);
  } catch {
    return false;
  }
}

export function validDraft(message: unknown, context: ContentContext): message is {
  data: Record<string, unknown>; path: string; org: string; site: string;
} {
  return isObject(message) && message.org === context.org && message.site === context.site
    && Boolean(context.path) && message.path === context.path && isObject(message.data);
}

/** Preview only: no inline editing, credentials, writes, or wildcard content messages. */
export function connectPreview(
  context: ContentContext,
  onDraft: (path: string, data: Record<string, unknown>) => void,
): () => void {
  if (window.parent === window || !context.path) return () => {};
  let protocol: 'sc' | 'legacy' | null = null;
  let editorOrigin = 'https://da.live';
  if (document.referrer) {
    const referrer = new URL(document.referrer).origin;
    if (trustedOrigin(referrer)) editorOrigin = referrer;
  }
  const receive = (event: MessageEvent) => {
    if (event.source !== window.parent || !trustedOrigin(event.origin) || !isObject(event.data)) return;
    const message = event.data;
    if (message.type === 'sc:connect' && message.v === 1 && protocol !== 'legacy'
      && message.edit === false && message.accepts === false) {
      protocol = 'sc';
      window.parent.postMessage({
        type: 'sc:connected', v: 1, org: context.org, site: context.site, path: context.path,
      }, event.origin);
    } else if (message.type === 'structured-content' && protocol !== 'sc'
      && validDraft(message, context)) {
      protocol = 'legacy';
      onDraft(message.path, message.data);
    } else if (protocol === 'sc' && message.type === 'sc:draft' && message.v === 1
      && validDraft(message, context)) {
      onDraft(message.path, message.data);
    }
  };
  window.addEventListener('message', receive);
  if (editorOrigin === 'https://da.live') {
    window.parent.postMessage({ type: 'sc:ready', v: 1 }, editorOrigin);
  } else {
    window.parent.postMessage({ type: 'structured-content-ready' }, editorOrigin);
  }
  return () => window.removeEventListener('message', receive);
}
