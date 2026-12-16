import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectPreview, trustedOrigin } from '../tools/kiosk/lib/preview';
import { contentContext } from '../tools/kiosk/lib/content';

test('exact trusted origins reject opaque, sibling, suffix and scheme lookalikes', () => {
  assert.equal(trustedOrigin('https://da.live'), true);
  assert.equal(trustedOrigin('https://da.live:443'), true);
  for (const origin of ['null', 'https://da.live.evil.test', 'https://evil.da.live', 'http://da.live', 'https://da.live:444', 'garbage']) {
    assert.equal(trustedOrigin(origin), false, origin);
  }
});

test('receiver pins context and protocol, validates sender window and cleans up', () => {
  const fake = new EventTarget();
  const sent: { message: unknown; origin: string }[] = [];
  const parent = { postMessage: (message: unknown, origin: string) => sent.push({ message, origin }) };
  Object.assign(fake, { parent });
  Object.defineProperty(globalThis, 'window', { value: fake, configurable: true });
  Object.defineProperty(globalThis, 'document', { value: { referrer: 'https://da.live/form' }, configurable: true });
  const context = contentContext('?org=exp-workspace&site=frescopa6&product=/roasts/atelier-decaf');
  const drafts: unknown[] = [];
  const emit = (data: unknown, origin = 'https://da.live', source: unknown = parent) => {
    const event = new Event('message');
    Object.assign(event, { data, origin, source });
    fake.dispatchEvent(event);
  };
  let dispose = () => {};
  try {
    dispose = connectPreview(context, (path, data) => drafts.push({ path, data }));
    assert.deepEqual(sent[0], { message: { type: 'sc:ready', v: 1 }, origin: 'https://da.live' });
    const draft = { type: 'sc:draft', v: 1, ...context, data: { name: 'Unsaved' } };
    emit(draft);
    assert.equal(drafts.length, 0);
    emit({ type: 'sc:connect', v: 1, edit: false, accepts: false });
    emit(draft, 'https://evil.test');
    emit(draft, 'https://da.live', {});
    emit({ ...draft, site: 'other' });
    emit({ ...draft, path: '/roasts/wrong' });
    emit({ ...draft, data: [] });
    emit({ ...draft, type: 'structured-content' });
    assert.equal(drafts.length, 0);
    emit(draft);
    assert.equal(drafts.length, 1);
    assert.equal(sent.every(({ origin }) => origin !== '*'), true);
    dispose();
    emit(draft);
    assert.equal(drafts.length, 1);
  } finally {
    dispose();
    Reflect.deleteProperty(globalThis, 'window');
    Reflect.deleteProperty(globalThis, 'document');
  }
});
