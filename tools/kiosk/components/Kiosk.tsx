'use client';

import {
  useCallback, useEffect, useMemo, useReducer, useRef, useState,
} from 'react';
import type { Menu, MenuItem, Tier } from '@/lib/types';
import { toModel, type A2uiMessage } from '@/lib/a2ui';
import { loadMenu, withDrafts, type ContentContext } from '@/lib/content';
import { subscribeLiveData, type Editor } from '@/lib/live-preview';
import { screensWithDrafts, type Screens } from '@/lib/screens';
import {
  basketCount, diffMenus, findItem, initialState, reducer, resolveDeepLink, type View,
} from '@/lib/kiosk-state';
import {
  A2uiAttract, A2uiMenu, Attract, CartScreen, IdleOverlay, MenuScreen, ProductScreen,
} from './Screens';
import PayloadDrawer, { type A2uiLogEntry } from './PayloadDrawer';
import A2uiScreen, { type A2uiAction } from './a2ui/A2uiScreen';
import Barista from './a2ui/Barista';
import EditorBar, { type LiveStatus } from './EditorBar';

const STAGE = { w: 1080, h: 1920 };
const IDLE_MS = 45_000;
const IDLE_COUNTDOWN = 10;
const SLIDE_MS = 5_000;
const DONE_MS = 12_000;
const TOAST_MS = 4_000;
const LOG_MAX = 40;
const EDITOR_BAR = 44;

type Drafts = Map<string, Record<string, unknown>>;

interface Props {
  context: ContentContext;
  initialMenu: Menu | null;
  tier: Tier;
  startView: View;
  startProduct?: string;
  pollSeconds: number;
  openPayload?: boolean;
  /** 'a2ui': the attract loop and the menu are drawn from A2UI messages (lib/a2ui.ts). */
  ui?: 'react' | 'a2ui';
  initialScreens?: Screens | null;
  /** Set when the kiosk runs as a DA Live extension: the editor's data replaces content reads. */
  editor?: Editor | null;
}

export default function Kiosk({
  context, initialMenu, tier, startView, startProduct, pollSeconds, openPayload = false, ui = 'react', initialScreens = null, editor = null,
}: Props) {
  const a2ui = ui === 'a2ui';
  const [s, dispatch] = useReducer(reducer, undefined, () => {
    const items = initialMenu?.items ?? [];
    const start = initialState(items, startView);
    // Deep link (e.g. from DA Channel Preview): ?product=<sku or story path>.
    const id = startProduct ? resolveDeepLink(items, startProduct) : null;
    return id ? reducer(start, { type: 'open', id }) : start;
  });
  const [menu, setMenu] = useState<Menu | null>(initialMenu);
  const [syncedAt, setSyncedAt] = useState(0);
  const [syncError, setSyncError] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [slide, setSlide] = useState(0);
  const [idle, setIdle] = useState(0);
  const [showJson, setShowJson] = useState(openPayload);
  const [scale, setScale] = useState(0.4);
  const lastTouch = useRef(Date.now());
  const latest = useRef(s);
  latest.current = s;
  const [screens, setScreens] = useState<Screens | null>(initialScreens);
  const [a2log, setA2log] = useState<A2uiLogEntry[]>([]);
  const [barista, setBarista] = useState(false);
  const drafts = useRef<Drafts>(new Map());
  const synced = useRef<MenuItem[]>(initialMenu?.items ?? []);
  const activeSync = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const openedDeepLink = useRef(false);
  const [live, setLive] = useState<LiveStatus>(editor ? (editor.liveData ? 'waiting' : 'unsupported') : 'off');

  /* The static client reads the selected external SC site, never this host's content. */
  const sync = useCallback(async () => {
    activeSync.current?.abort();
    const request = new AbortController();
    activeSync.current = request;
    const timeout = setTimeout(() => request.abort(), 12000);
    try {
      const next = await loadMenu(context, initialMenu?.items ?? [], request.signal);
      if (!mounted.current || request.signal.aborted) return;
      synced.current = next.items;
      next.items = withDrafts(next.items, drafts.current);
      const before = latest.current.items;
      const changed = diffMenus(before, next.items);
      const removed = before.filter((i) => !next.items.some((n) => n.id === i.id));
      setMenu(next);
      setSyncedAt(Date.now());
      setSyncError('');
      setScreens(next.screens ?? null);
      if (changed.length || removed.length || !before.length) {
        dispatch({ type: 'menuLoaded', items: next.items, changed });
      }
      if (changed.length || removed.length) {
        const names = [...next.items.filter((i) => changed.includes(i.id)), ...removed].map((i) => i.name);
        dispatch({ type: 'toast', text: `Menu updated · ${names.join(', ')}` });
      }
    } catch (error) {
      if (!mounted.current || activeSync.current !== request) return;
      console.error('kiosk: SC sync failed', error);
      setSyncError(request.signal.aborted ? 'SC request timed out.' : (error as Error).message);
    } finally {
      clearTimeout(timeout);
      if (activeSync.current === request) activeSync.current = null;
    }
  }, [context, initialMenu]);

  /* ---- In the editor: its live data, unsaved edits included, is the record's content ---- */
  useEffect(() => {
    if (!editor) return undefined;
    return subscribeLiveData(editor, ({ path, data }) => {
      setLive(data ? 'live' : 'waiting');
      if (!data) return;
      drafts.current.set(path, data);
      const items = withDrafts(synced.current, drafts.current);
      const changed = diffMenus(latest.current.items, items);
      if (changed.length) dispatch({ type: 'menuLoaded', items, changed: [] });
      setScreens((prev) => (prev ? { ...prev } : prev)); // re-applies the screen drafts below
    });
  }, [editor]);

  const showRecord = useCallback(() => {
    const id = resolveDeepLink(latest.current.items, context.path);
    if (id) dispatch({ type: 'open', id });
  }, [context.path]);

  useEffect(() => {
    if (!startProduct || openedDeepLink.current) return;
    const id = resolveDeepLink(s.items, startProduct);
    if (id) {
      openedDeepLink.current = true;
      dispatch({ type: 'open', id });
    }
  }, [s.items, startProduct]);

  const shownScreens = useMemo(() => (screens ? screensWithDrafts(screens, drafts.current) : null), [screens]);
  const attractModel = useMemo(() => (shownScreens ? toModel(shownScreens.attract, s.items) : null), [shownScreens, s.items]);
  const menuModel = useMemo(() => (shownScreens ? toModel(shownScreens.menu, s.items) : null), [shownScreens, s.items]);

  const onA2uiAction = useCallback(({ name, context }: A2uiAction) => {
    if (name === 'open_product' && typeof context.id === 'string') {
      setBarista(false);
      dispatch({ type: 'open', id: context.id });
    }
    else if (name === 'start_order') dispatch({ type: 'go', view: 'menu' });
  }, []);
  const onA2uiMessages = useCallback((surfaceId: string, msgs: A2uiMessage[]) => {
    const at = Date.now();
    setA2log((log) => [...msgs.map((message) => ({ surfaceId, at, message })).reverse(), ...log].slice(0, LOG_MAX));
  }, []);

  useEffect(() => {
    mounted.current = true;
    if (editor) return () => { mounted.current = false; };
    sync();
    const id = setInterval(sync, pollSeconds * 1000);
    return () => {
      mounted.current = false;
      activeSync.current?.abort();
      clearInterval(id);
    };
  }, [sync, pollSeconds, initialMenu, editor]);

  /* SC-only demo baskets remain local; no Commerce credentials or writes are shipped. */
  const addToCart = useCallback(async () => {
    const st = latest.current;
    const item = findItem(st, st.current);
    if (!item || st.busy) return;
    if (item.source === 'aem') {
      dispatch({ type: 'localAdd' });
      return;
    }
    dispatch({ type: 'toast', text: 'Adobe Commerce is not connected. Catalogue prices and stock are snapshots.' });
  }, []);

  const setQty = useCallback(() => {
    dispatch({ type: 'toast', text: 'Adobe Commerce is not connected.' });
  }, []);

  const checkout = () => {
    dispatch({ type: 'toast', text: 'Demo basket only. No order has been submitted; checkout is not connected.' });
  };

  /* ---- Clocks: status pill, attract slideshow, idle countdown ---- */
  useEffect(() => {
    if (window.parent !== window) return undefined;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      const busy = !['attract', 'done'].includes(s.view);
      const idleFor = t - lastTouch.current;
      if (!busy || idleFor < IDLE_MS) {
        setIdle(0);
        return;
      }
      const remaining = IDLE_COUNTDOWN - Math.floor((idleFor - IDLE_MS) / 1000);
      if (remaining <= 0) {
        setIdle(0);
        dispatch({ type: 'reset' });
      } else {
        setIdle(remaining);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [s.view]);

  useEffect(() => {
    if (s.view !== 'attract') return undefined;
    const id = setInterval(() => setSlide((n) => n + 1), SLIDE_MS);
    return () => clearInterval(id);
  }, [s.view]);

  useEffect(() => {
    if (s.view !== 'done') return undefined;
    const id = setTimeout(() => dispatch({ type: 'reset' }), DONE_MS);
    return () => clearTimeout(id);
  }, [s.view]);

  useEffect(() => {
    if (!s.toast) return undefined;
    const id = setTimeout(() => dispatch({ type: 'clearToast' }), TOAST_MS);
    return () => clearTimeout(id);
  }, [s.toast]);

  /* ---- Touch tracking, presenter key, stage scaling, PWA ---- */
  useEffect(() => {
    const touch = () => { lastTouch.current = Date.now(); };
    const key = (e: KeyboardEvent) => { if (e.key.toLowerCase() === 'j') setShowJson((v) => !v); };
    const bar = editor ? EDITOR_BAR : 0;
    const fit = () => setScale(Math.min(window.innerWidth / STAGE.w, (window.innerHeight - bar) / STAGE.h));
    fit();
    window.addEventListener('pointerdown', touch, { capture: true });
    window.addEventListener('keydown', touch, { capture: true });
    window.addEventListener('keydown', key);
    window.addEventListener('resize', fit);
    return () => {
      window.removeEventListener('pointerdown', touch, { capture: true });
      window.removeEventListener('keydown', touch, { capture: true });
      window.removeEventListener('keydown', key);
      window.removeEventListener('resize', fit);
    };
  }, [editor]);

  const ago = syncedAt ? Math.max(0, Math.round((now - syncedAt) / 1000)) : null;
  const current = findItem(s, s.current);

  const views: Record<View, React.ReactNode> = {
    attract: a2ui && attractModel
      ? <A2uiAttract dispatch={dispatch}><A2uiScreen surfaceId="attract" model={attractModel} onAction={onA2uiAction} onMessages={onA2uiMessages} /></A2uiAttract>
      : <Attract s={s} dispatch={dispatch} slide={slide} />,
    menu: a2ui && menuModel
      ? <A2uiMenu s={s} dispatch={dispatch} onBarista={() => setBarista(true)}><A2uiScreen surfaceId="menu" model={menuModel} onAction={onA2uiAction} onMessages={onA2uiMessages} /></A2uiMenu>
      : <MenuScreen s={s} dispatch={dispatch} />,
    product: <ProductScreen s={s} dispatch={dispatch} onAdd={addToCart} />,
    cart: <CartScreen s={s} dispatch={dispatch} onCheckout={checkout} onQty={setQty} />,
    pay: <CartScreen s={s} dispatch={dispatch} onCheckout={checkout} onQty={setQty} />,
    done: <CartScreen s={s} dispatch={dispatch} onCheckout={checkout} onQty={setQty} />,
  };

  const stage = (
    <main className="stage" style={{ '--scale': scale } as React.CSSProperties} aria-live="polite">
      {s.items.length || s.view !== 'attract'
        ? views[s.view]
        : <p className="boot">{syncError ? 'The menu is unavailable. Retrying…' : 'Loading the menu…'}</p>}

      <button
        type="button"
        className={`status${syncError ? ' err' : ''}`}
        onClick={(e) => { e.stopPropagation(); setShowJson((v) => !v); }}
        title="Show content source and demo catalogue data"
      >
        <i />
        {editor ? `${context.org}/${context.site} · from the editor · demo catalogue` : `${context.org}/${context.site} · ${tier} · demo catalogue${syncError ? ' · SC unavailable' : syncedAt ? ` · SC synced ${ago}s ago` : ' · SC loading'}`}
      </button>

      {showJson && menu && (
        <PayloadDrawer menu={menu} item={current} tier={tier} a2ui={a2ui ? { log: a2log, screens: shownScreens } : undefined} onClose={() => setShowJson(false)} />
      )}
      {barista && s.view === 'menu' && (
        <Barista items={s.items} tier={tier} onAction={onA2uiAction} onMessages={onA2uiMessages} onClose={() => setBarista(false)} />
      )}
      <div className="preview-banner" role="note">Demo · no payments or orders · {tier} SC content</div>
      {syncError && (
        <div className="content-error" role="alert">
          <p>{syncError} Editor drafts still work.</p>
          <button type="button" className="ghost" onClick={() => sync()}>Retry SC content</button>
        </div>
      )}
      {s.toast && <div className="toast" role="status">{s.toast}</div>}
      {idle > 0 && (
        <IdleOverlay
          seconds={idle}
          onStay={() => { lastTouch.current = Date.now(); setIdle(0); }}
        />
      )}
    </main>
  );

  if (!editor) return stage;
  return (
    <>
      <EditorBar context={context} status={live} onShowRecord={showRecord} />
      {stage}
    </>
  );
}
