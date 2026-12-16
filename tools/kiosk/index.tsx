import { createRoot } from 'react-dom/client';
import Kiosk from './components/Kiosk';
import { contentContext, initialMenu } from './lib/content';
import catalogue from '../../data/kiosk-menu.json';
import type { MenuItem } from './lib/types';

document.title = 'Fréscopa Roast Bar';
document.documentElement.lang = 'en';
document.documentElement.classList.add(
  'hanken_grotesk_64e1985d-module__trJxcW__variable',
  'schibsted_grotesk_b755ed8-module__9TgySW__variable',
);
const root = document.createElement('div');
root.id = 'kiosk';
document.body.replaceChildren(root);

try {
  const context = contentContext(window.location.search);
  const params = new URLSearchParams(window.location.search);
  const menu = initialMenu(context, catalogue.items as MenuItem[]);
  const meta = document.querySelector('meta[name="sc:site"]') ?? document.createElement('meta');
  meta.setAttribute('name', 'sc:site');
  meta.setAttribute('content', `${context.org}/${context.site}`);
  if (!meta.parentElement) document.head.append(meta);
  createRoot(root).render(
    <Kiosk
      context={context}
      initialMenu={menu}
      tier={context.tier}
      startView={params.get('start') === 'menu' ? 'menu' : 'attract'}
      startProduct={context.product || undefined}
      pollSeconds={Math.max(5, Number(params.get('poll')) || 15)}
      openPayload={params.get('payload') === '1'}
      ui={params.get('ui') === 'a2ui' ? 'a2ui' : 'react'}
      initialScreens={menu.screens}
    />,
  );
} catch (error) {
  console.error('kiosk: unable to start', error);
  const message = document.createElement('p');
  message.className = 'startup-error';
  message.setAttribute('role', 'alert');
  message.textContent = `Unable to open the kiosk: ${(error as Error).message}`;
  root.append(message);
}
