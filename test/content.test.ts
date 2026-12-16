import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import {
  contentContext, initialMenu, loadMenu, recordPath, withDrafts,
} from '../tools/kiosk/lib/content';
import { reducer, initialState, resolveDeepLink } from '../tools/kiosk/lib/kiosk-state';
import { screensFromRecords, screensWithDrafts } from '../tools/kiosk/lib/screens';
import catalogue from '../data/kiosk-menu.json';
import type { MenuItem } from '../tools/kiosk/lib/types';

const items = catalogue.items as MenuItem[];
const copied = contentContext('?org=exp-workspace&site=frescopa6&tier=preview&product=/roasts/atelier-decaf');
const path = '/forms/sc-studio/roasts/atelier-decaf';
const draft = {
  name: 'Unsaved roast', price: 18, origin: 'New origin', tastingNotes: ['One', 'Two'],
  image: 'https://example.com/new.jpg', imageAlt: 'New image', description: '<p>Draft story</p>',
};

test('source selection is explicit, never inferred from the hosting site, and maps copied paths', () => {
  assert.equal(contentContext('').site, 'frescopa26');
  assert.equal(copied.path, path);
  assert.equal(copied.product, path);
  assert.equal(copied.delivery, 'eds');
  assert.equal(contentContext('').delivery, 'worker');
  assert.equal(contentContext('?org=team&site=other&root=/stories&product=/roasts/decaf').path, '/stories/decaf');
  for (const search of [
    '?org=team', '?site=other', '?org=kozmaadrian&site=frescopa-kiosk-demo', '?tier=source', '?delivery=invalid',
    '?product=//evil.example/x', '?product=/roasts/../x', '?product=/roasts/%2e%2e/x',
  ]) assert.throws(() => contentContext(search));
  assert.equal(recordPath('/roasts/decaf.json'), '/roasts/decaf');
});

test('an explicit site never starts with another site’s SC records or enrichment', () => {
  const menu = initialMenu(copied, items);
  assert.ok(menu.items.length);
  assert.ok(menu.items.every((item) => item.source === 'commerce' && !item.storyPath));
  assert.equal(menu.items.find((item) => item.sku === 'HBMR211')?.image, '');
  assert.equal(menu.items.some((item) => item.name === 'Atelier Decaf'), false);
  assert.equal(menu.source.aemEndpoint, `https://main--frescopa6--exp-workspace.aem.page${path}.json`);
});

test('unpublished drafts create the selected record, resolve its deep link and update an existing basket', () => {
  const menu = initialMenu(copied, items);
  const updated = withDrafts(menu.items, new Map([[path, draft]]));
  const id = resolveDeepLink(updated, path);
  assert.equal(id, path);
  const product = updated.find((item) => item.id === id)!;
  assert.equal(product.name, 'Unsaved roast');
  assert.deepEqual(product.notes, ['One', 'Two']);
  assert.equal(product.image, draft.image);
  let state = reducer(initialState(updated), { type: 'open', id: id! });
  state = reducer(state, { type: 'localAdd' });
  const latest = withDrafts(menu.items, new Map([[path, { ...draft, name: 'Latest', price: 21 }]]));
  state = reducer(state, { type: 'menuLoaded', items: latest, changed: [] });
  assert.equal(state.localLines[0].name, 'Latest');
  assert.equal(state.localLines[0].price, 21);
  assert.equal(menu.items.some((item) => item.storyPath === path), false);
});

test('clearing draft fields clears stale content and unsafe image URLs never render', () => {
  const first = withDrafts([], new Map([[path, draft]]));
  const latest = withDrafts(first, new Map([[path, {
    ...draft, name: '', description: '', image: 'javascript:alert(1)', tastingNotes: [],
  }]]));
  assert.equal(latest[0].name, '');
  assert.equal(latest[0].description, '');
  assert.equal(latest[0].image, '');
  assert.deepEqual(latest[0].notes, []);
});

test('drafts preserve the delivered story schema and infer SKU-linked product stories', () => {
  const product = items.find((item) => item.storySchema === 'product-story')!;
  assert.ok(product);
  const updated = withDrafts([product], new Map([[product.storyPath!, { sku: product.sku, story: 'Draft product story' }]]));
  assert.equal(updated[0].storySchema, 'product-story');
  assert.equal(updated[0].description, 'Draft product story');
  const added = withDrafts([], new Map([['/product-stories/new', { sku: 'NEW-SKU', name: 'New item', price: 18 }]]));
  assert.equal(added[0].storySchema, 'product-story');
});

test('kiosk screens and unpublished drafts support native record folders on the selected site', () => {
  const screenPath = '/forms/sc-studio/kiosk/menu';
  const data = { title: 'Copied menu', sections: [{ type: 'banner', heading: 'Copied heading' }] };
  const defaults = screensFromRecords([]);
  const delivered = screensFromRecords([{ path: screenPath, metadata: { schemaName: 'kiosk-screen' }, data }]);
  assert.equal(delivered.menu.path, screenPath);
  assert.equal(delivered.menu.title, data.title);
  const updated = screensWithDrafts(defaults, new Map([[screenPath, data]]));
  assert.equal(updated.menu.path, screenPath);
  assert.equal(updated.menu.sections[0].heading, 'Copied heading');
  assert.equal(updated.attract, defaults.attract);
});

test('EDS reads the exact native JSON record on page/live, without a query index or worker', async () => {
  const calls: string[] = [];
  const fetcher = mock.method(globalThis, 'fetch', async (input, init) => {
    calls.push(String(input));
    assert.equal(init?.credentials, 'omit');
    assert.equal(init?.method, undefined);
    return Response.json({ metadata: { schemaName: 'roast' }, data: draft });
  });
  try {
    for (const tier of ['preview', 'live'] as const) {
      const context = { ...copied, tier };
      const menu = await loadMenu(context, items, new AbortController().signal);
      const url = `https://main--frescopa6--exp-workspace.aem.${tier === 'preview' ? 'page' : 'live'}${path}.json`;
      assert.equal(calls.at(-1), url);
      assert.equal(menu.source.aemEndpoint, url);
      assert.equal(menu.items.find((item) => item.storyPath === path)?.name, draft.name);
      assert.equal(menu.items.some((item) => item.storyPath === '/roasts/atelier-decaf'), false);
    }
    assert.equal(calls.length, 2);
    await assert.rejects(loadMenu({ ...copied, path: '' }, items, new AbortController().signal), /needs a record path/);
    assert.equal(calls.length, 2);
  } finally { fetcher.mock.restore(); }
});

test('legacy worker reads paginate and fetch fresh records from DA-SC, never the hosting site', async () => {
  const calls: string[] = [];
  const fetcher = mock.method(globalThis, 'fetch', async (input, init) => {
    const url = String(input);
    calls.push(url);
    assert.equal(init?.credentials, 'omit');
    assert.equal(init?.method, undefined);
    if (url.endsWith(path)) return Response.json({ metadata: { schemaName: 'roast' }, data: draft });
    const offset = new URL(url).searchParams.get('offset');
    return Response.json({
      total: 2,
      data: [{
        path: `/forms/sc-studio/roasts/roast-${offset}`,
        metadata: { schemaName: 'roast' },
        data: { name: `Roast ${offset}`, price: 17 },
      }],
    });
  });
  try {
    const menu = await loadMenu({ ...copied, delivery: 'worker' }, items, new AbortController().signal);
    assert.equal(calls.length, 3);
    assert.ok(calls.slice(0, 2).every((url) => url.startsWith('https://sc-api.aem.services/preview/exp-workspace/frescopa6/')));
    assert.equal(calls[2], `https://da-sc.adobeaem.workers.dev/preview/exp-workspace/frescopa6${path}`);
    assert.equal(menu.items.find((item) => item.storyPath === path)?.name, draft.name);
    assert.equal(menu.items.some((item) => item.storyPath === '/roasts/atelier-decaf'), false);
  } finally { fetcher.mock.restore(); }
});

test('SC failures and malformed responses are explicit, not another site’s fallback', async () => {
  const fetcher = mock.method(globalThis, 'fetch', async () => new Response('', { status: 403 }));
  try {
    await assert.rejects(loadMenu(copied, items, new AbortController().signal), /403/);
    fetcher.mock.mockImplementation(async () => Response.json({ data: [] }));
    await assert.rejects(loadMenu(copied, items, new AbortController().signal), /Invalid selected SC document/);
    fetcher.mock.mockImplementation(async () => Response.json({ total: 2, data: [] }));
    await assert.rejects(loadMenu({ ...copied, delivery: 'worker' }, items, new AbortController().signal), /incomplete page/);
    const networkError = new TypeError('Failed to fetch');
    fetcher.mock.mockImplementation(async () => { throw networkError; });
    await assert.rejects(loadMenu(copied, items, new AbortController().signal), (error: Error) => (
      /CORS/.test(error.message) && error.cause === networkError
    ));
  } finally { fetcher.mock.restore(); }
});
