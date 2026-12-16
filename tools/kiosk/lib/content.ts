import type { CommerceProduct, Menu, MenuItem, Story, Tier } from './types';
import { aemOnlyItem, applyStoryDraft, mergeMenu } from './merge';
import { screensFromRecords } from './screens';

export const SC_API = 'https://sc-api.aem.services';
export interface ContentContext {
  org: string;
  site: string;
  tier: Tier;
  path: string;
  product: string;
  explicit: boolean;
}
interface RecordDocument {
  path: string;
  metadata?: { schemaName?: string };
  data?: Record<string, unknown>;
}
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
export const isObject = (value: unknown): value is Record<string, unknown> => (
  value !== null && typeof value === 'object' && !Array.isArray(value)
);

export function recordPath(value: string): string {
  const path = value.replace(/\.(json|html)$/, '');
  if (!/^\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(path)) {
    throw new Error('Invalid SC record path.');
  }
  return path;
}

export function contentContext(search: string): ContentContext {
  const params = new URLSearchParams(search);
  const explicit = params.has('org') || params.has('site');
  const org = params.get('org') ?? (explicit ? '' : 'aemxsc');
  const site = params.get('site') ?? (explicit ? '' : 'frescopa26');
  if (![org, site].every((part) => /^[a-z0-9][a-z0-9-]*$/.test(part))) {
    throw new Error('Provide both a valid org and site.');
  }
  if (org === 'kozmaadrian' && site === 'frescopa-kiosk-demo') {
    throw new Error('Choose an external SC site, not this application’s own content store.');
  }
  const tier = params.get('tier') ?? 'live';
  if (tier !== 'preview' && tier !== 'live') throw new Error('Tier must be preview or live.');
  const root = recordPath(params.get('root')
    ?? (org === 'exp-workspace' && site === 'frescopa6' ? '/forms/sc-studio/roasts' : '/roasts'));
  let product = params.get('product') ?? '';
  if (product.startsWith('/')) {
    product = recordPath(product);
    if (product.startsWith('/roasts/') && root !== '/roasts') {
      product = `${root}/${product.slice('/roasts/'.length)}`;
    }
  } else if (product && !/^[A-Za-z0-9-]{2,80}$/.test(product)) {
    throw new Error('Invalid product.');
  }
  const path = params.has('path') ? recordPath(params.get('path')!) : (product.startsWith('/') ? product : '');
  return { org, site, tier, path, product, explicit };
}

function source(context: ContentContext): Menu['source'] {
  return {
    commerceEndpoint: 'Bundled demo catalogue; Commerce is not connected',
    commerceQuery: '',
    aemEndpoint: `${SC_API}/${context.tier}/${context.org}/${context.site}/query.json`,
    aemQuery: 'schemaName:roast or schemaName:product-story',
    fetchedAt: new Date().toISOString(),
  };
}

/** Strip the original site's authored enrichment from the demo Commerce catalogue. */
function productsFromSnapshot(items: MenuItem[]): CommerceProduct[] {
  return items.filter((item) => item.source === 'commerce').map((item) => ({
    sku: item.sku,
    name: item.name,
    price: item.price,
    currency: item.currency,
    inStock: item.inStock,
    lowStock: item.lowStock,
    options: item.options,
    description: item.storyPath ? '' : item.description,
    image: item.storyPath ? '' : item.image,
  }));
}

export function initialMenu(context: ContentContext, items: MenuItem[]): Menu {
  return {
    items: context.explicit ? mergeMenu(productsFromSnapshot(items), new Map()) : items,
    source: source(context),
    raw: {},
    screens: screensFromRecords([]),
  };
}

export function toStory(path: string, schema: string, data: Record<string, unknown>): Story | null {
  const sku = text(data.sku);
  const name = text(data.name);
  const price = typeof data.price === 'number' && Number.isFinite(data.price) && data.price >= 0
    ? data.price : null;
  if (!sku && (!name || price === null)) return null;
  const notes = Array.isArray(data.tastingNotes) ? data.tastingNotes : data.highlights;
  const image = text(data.image);
  return {
    path, schema, sku, name, price,
    subtitle: text(data.origin) || text(data.headline),
    description: text(data.description) || text(data.story),
    image: image.startsWith('https://') ? image : '',
    imageAlt: text(data.imageAlt) || name || sku,
    notes: Array.isArray(notes) ? notes.filter((note): note is string => typeof note === 'string') : [],
    featured: data.featured === true,
  };
}

export function withDrafts(items: MenuItem[], drafts: Map<string, Record<string, unknown>>): MenuItem[] {
  const next = [...items];
  drafts.forEach((data, path) => {
    let index = next.findIndex((item) => item.storyPath === path);
    if (index < 0 && text(data.sku)) index = next.findIndex((item) => item.sku === text(data.sku));
    if (index >= 0) {
      next[index] = applyStoryDraft({
        ...next[index], storyPath: path, storySchema: next[index].storySchema || (text(data.sku) ? 'product-story' : 'roast'),
      }, data);
    } else {
      const story = toStory(path, text(data.sku) ? 'product-story' : 'roast', data);
      const item = story ? aemOnlyItem(story) : null;
      if (item) next.push(item);
    }
  });
  return next;
}

async function getJson(url: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(url, { signal, cache: 'no-store', credentials: 'omit' });
  if (!response.ok) throw new Error(`SC content returned ${response.status}: ${url}`);
  return response.json();
}

function documentFrom(value: unknown): RecordDocument | null {
  if (!isObject(value) || typeof value.path !== 'string' || !isObject(value.data)) return null;
  const metadata = isObject(value.metadata) ? value.metadata : {};
  return {
    path: recordPath(value.path),
    metadata: { schemaName: typeof metadata.schemaName === 'string' ? metadata.schemaName : undefined },
    data: value.data,
  };
}

/** Only GET public preview/live SC. Never use the hosting site's content or source/auth APIs. */
export async function loadMenu(context: ContentContext, snapshot: MenuItem[], signal: AbortSignal): Promise<Menu> {
  const base = `${SC_API}/${context.tier}/${context.org}/${context.site}`;
  const records: RecordDocument[] = [];
  let offset = 0;
  let total = 0;
  do {
    const page = await getJson(`${base}/query.json?limit=1000&offset=${offset}`, signal);
    if (!isObject(page) || !Array.isArray(page.data) || typeof page.total !== 'number'
      || !Number.isSafeInteger(page.total) || page.total < 0) throw new Error('Invalid SC index response.');
    total = page.total;
    if (!page.data.length && offset < total) throw new Error('The SC index returned an incomplete page.');
    records.push(...page.data.map(documentFrom).filter((record): record is RecordDocument => record !== null));
    offset += page.data.length;
  } while (offset < total);
  if (context.path) {
    const selected = await getJson(`${base}${context.path}.json`, signal);
    if (!isObject(selected) || !isObject(selected.data)) throw new Error('Invalid selected SC document.');
    const record = documentFrom({ ...selected, path: context.path });
    if (!record) throw new Error('Invalid selected SC document.');
    const index = records.findIndex(({ path }) => path === context.path);
    if (index >= 0) records[index] = record;
    else records.push(record);
  }
  const stories = new Map<string, Story>();
  const extras: Story[] = [];
  const raw: Menu['raw'] = {};
  records.forEach((record) => {
    const schema = record.metadata?.schemaName ?? '';
    if (!['roast', 'product-story'].includes(schema) || !record.data) return;
    const story = toStory(record.path, schema, record.data);
    if (!story) return;
    if (story.sku) stories.set(story.sku, story);
    else extras.push(story);
    raw[story.sku || story.path] = { commerce: 'Demo catalogue snapshot', story: record };
  });
  return {
    items: mergeMenu(productsFromSnapshot(snapshot), stories, extras),
    source: source(context),
    raw,
    screens: screensFromRecords(records),
  };
}
