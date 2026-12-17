import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  editorContext, standaloneUrl, subscribeLiveData, toLiveData, waitForEditor,
} from '../tools/kiosk/lib/live-preview';

const project = { org: 'exp-workspace', repo: 'frescopa6', site: 'frescopa6', path: '/forms/sc-studio/roasts/atelier-decaf' };
let fake: EventTarget & { parent?: unknown };
const parent = {};

beforeEach(() => {
  fake = Object.assign(new EventTarget(), { parent });
  Object.defineProperty(globalThis, 'window', { value: fake, configurable: true });
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'window');
});

function emit(data: unknown, { origin = 'https://da.live', source = parent as unknown, ports = [] as MessagePort[] } = {}) {
  const event = new Event('message');
  Object.assign(event, { data, origin, source, ports });
  fake.dispatchEvent(event);
}

test('reads the kiosk context from the editor project and rejects invalid ones', () => {
  const context = editorContext(project);
  assert.equal(context?.org, 'exp-workspace');
  assert.equal(context?.site, 'frescopa6');
  assert.equal(context?.tier, 'preview');
  assert.equal(context?.delivery, 'eds');
  assert.equal(context?.path, project.path);
  assert.equal(context?.product, project.path);
  for (const bad of [null, { ...project, path: '/' }, { ...project, path: '/a/../b' }, { ...project, org: 'Bad Org' }]) {
    assert.equal(editorContext(bad), null);
  }
});

test('accepts only a ready handshake with a port from the parent window at da.live', async () => {
  const { port1, port2 } = new MessageChannel();
  try {
    const pending = waitForEditor(1000);
    const ready = { ready: true, context: project, token: 'secret', capabilities: { liveData: 1 } };
    emit(ready, { origin: 'https://evil.test', ports: [port2] });
    emit(ready, { source: {}, ports: [port2] });
    emit(ready);
    emit({ ...ready, ready: false }, { ports: [port2] });
    emit(ready, { ports: [port2] });
    const editor = await pending;
    assert.equal(editor?.port, port2);
    assert.equal(editor?.liveData, true);
    assert.equal(editor?.context.path, project.path);
    assert.equal(JSON.stringify(editor).includes('secret'), false);
  } finally {
    port1.close();
    port2.close();
  }
});

test('runs standalone when not framed or when no editor connects', async () => {
  fake.parent = fake;
  assert.equal(await waitForEditor(10), null);
  fake.parent = parent;
  assert.equal(await waitForEditor(10), null);
});

test('validates live data for the kiosk record', () => {
  const message = { action: 'liveData', path: project.path, schemaName: 'roast', data: { name: 'Kona' } };
  assert.deepEqual(toLiveData(message, project.path), { path: project.path, schemaName: 'roast', data: { name: 'Kona' } });
  assert.deepEqual(toLiveData({ ...message, schemaName: null, data: null }, project.path)?.data, null);
  for (const bad of [{ ...message, path: '/other' }, { ...message, data: [] }, { ...message, action: 'liveDocument' }, { ...message, schemaName: 1 }]) {
    assert.equal(toLiveData(bad, project.path), null);
  }
});

test('subscribes when the editor supports live data and unsubscribes on cleanup', async () => {
  const { port1, port2 } = new MessageChannel();
  const host: unknown[] = [];
  port1.onmessage = ({ data }) => {
    host.push(data);
    if (data.action === 'subscribeLiveData') {
      port1.postMessage({ action: 'liveData', path: '/other', schemaName: 'roast', data: { name: 'Other' } });
      port1.postMessage({ action: 'liveData', path: project.path, schemaName: 'roast', data: { name: 'Unsaved' } });
    }
  };
  const context = editorContext(project)!;
  try {
    assert.equal(subscribeLiveData({ origin: 'https://da.live', port: port2, context, liveData: false }, () => {})(), undefined);
    const received: unknown[] = [];
    const unsubscribe = subscribeLiveData({ origin: 'https://da.live', port: port2, context, liveData: true }, (data) => received.push(data));
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    assert.deepEqual(received, [{ path: project.path, schemaName: 'roast', data: { name: 'Unsaved' } }]);
    unsubscribe();
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    assert.deepEqual(host, [{ action: 'subscribeLiveData' }, { action: 'unsubscribeLiveData' }]);
  } finally {
    port1.close();
    port2.close();
  }
});

test('links the same record in the standalone kiosk', () => {
  const url = new URL(standaloneUrl(editorContext(project)!, 'https://sclive--frescopa-kiosk-demo--kozmaadrian.aem.page/?x=1'));
  assert.equal(url.origin, 'https://sclive--frescopa-kiosk-demo--kozmaadrian.aem.page');
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    org: 'exp-workspace', site: 'frescopa6', tier: 'preview', product: project.path,
  });
});
