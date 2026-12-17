import { createRoot } from 'react-dom/client';
import Kiosk from './components/Kiosk';
import { contentContext, initialMenu } from './lib/content';
import { waitForEditor } from './lib/live-preview';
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

if (window.parent !== window) {
  const waiting = document.createElement('p');
  waiting.className = 'startup-error';
  waiting.setAttribute('role', 'status');
  waiting.textContent = 'Connecting to the editor…';
  root.append(waiting);
}

try {
  // In a DA Live editor the handshake names the site and record; standalone, the URL does.
  const editor = await waitForEditor();
  const context = editor?.context ?? contentContext(window.location.search);
  const params = new URLSearchParams(window.location.search);
  const menu = initialMenu(context, catalogue.items as MenuItem[]);
  root.replaceChildren();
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
      editor={editor}
    />,
  );
} catch (error) {
  console.error('kiosk: unable to start', error);
  const message = document.createElement('p');
  message.className = 'startup-error';
  message.setAttribute('role', 'alert');
  message.textContent = `Unable to open the kiosk: ${(error as Error).message}`;
  root.replaceChildren(message);
}
