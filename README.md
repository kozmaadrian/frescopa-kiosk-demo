# Fréscopa kiosk demo

A static-client port of [AEMXSC/frescopa-kiosk](https://github.com/AEMXSC/frescopa-kiosk),
source revision `0e6199756959af37a1081f1192ba5b924031a622`. The original source
checkout is not modified. The React screens, catalogue navigation, product options,
SC-only demo basket, stage scaling and optional A2UI renderer come from that app.

**The hosting repository's authored content is not application data.** The client
does not load its config, query index, navigation, footer, fragments, or content.
`index.html` is a standalone code-owned entry. On AEM, `head.html` boots the same
client and replaces any generated page markup rather than decorating it.
No AEM publication, source writes or customer configuration changes are required
by the application.

## Content and preview

The default experience uses a bundled public demo catalogue and reads SC stories
from `aemxsc/frescopa26`. Catalogue prices and stock are snapshots, not live Commerce.
Selecting another site removes the original site's SC enrichment and records.
Failed SC reads are reported explicitly and never fall back to another site's stories.

Selected sites use **EDS delivery** by default: `tier=preview` reads from
`https://main--{site}--{org}.aem.page{path}.json`, and `tier=live` reads from
`https://main--{site}--{org}.aem.live{path}.json`. In particular, Frescopa6 does
not use the SC query service or a delivery worker. Its selected record loads
directly without a query index. Pass `product` or `path`; automatic discovery
of a complete EDS catalogue is not configured.

The original `aemxsc/frescopa26` demo retains worker delivery by default.
`delivery=eds` or `delivery=worker` can explicitly select a delivery model for
another site. Worker mode queries SC API and re-reads the selected record from
DA-SC, matching the original application's separation of services.

Because the kiosk and the selected EDS site have different origins, the delivery
site must allow the kiosk origin through CORS. For Frescopa6, the relevant part
of its EDS site configuration's `headers` object is:

```json
{
  "/forms/sc-studio/**.json": [
    {
      "key": "access-control-allow-origin",
      "value": "https://main--frescopa-kiosk-demo--kozmaadrian.aem.live"
    }
  ]
}
```

Merge this rule without replacing unrelated headers. Do not allow arbitrary
origins or add credential support. See [Custom HTTP Response Headers](https://www.aem.live/docs/custom-headers).
A missing CORS header is a delivery-site configuration issue, not missing
published content; the client reports it without switching to another backend.

Example URLs:

```text
/?tier=preview&product=/roasts/atelier-decaf
/?org=exp-workspace&site=frescopa6&tier=preview&product=/forms/sc-studio/roasts/atelier-decaf
```

For another record folder, add `root=/your/roasts`. The copied
`exp-workspace/frescopa6` site defaults to `/forms/sc-studio/roasts`.
`product` accepts an SC path or catalogue SKU; `path` can explicitly identify the
SC document when `product` is a SKU. Also supported: `start=menu`, `ui=a2ui`,
`payload=1`, and `poll=15` (minimum five seconds).

## Live preview in the DA Live form editor

The kiosk is also a DA Live extension. Add it as a plugin row in the site's
`library` sheet (Config > Plugins); the form editor lists it in its tool panel:

| title | path | experience |
|---|---|---|
| Kiosk preview | `https://main--frescopa-kiosk-demo--kozmaadrian.aem.live/` | inline |

In the editor, the kiosk waits for DA Live's `ready` handshake. It accepts it
only from the parent window at `https://da.live`, takes the org, site and
document path from it, and when the host advertises `capabilities.liveData`,
subscribes over the handshake's MessagePort:

- the kiosk sends `{ action: 'subscribeLiveData' }`;
- the editor replies with `{ action: 'liveData', path, schemaName, data }` and
  sends it again after every change, unsaved edits included;
- the kiosk renders `data` as the record, without a reload, and ignores live data
  for any other path.

That is the whole contract ([lib/live-preview.ts](tools/kiosk/lib/live-preview.ts)),
so the kiosk loads nothing from DA Live. DA Live's extension SDK offers the same
subscription as `actions.subscribeLiveData`. The handshake also carries the
user's IMS token; the kiosk reads only public content and never keeps it.

In the editor the record comes only from the live data, so the kiosk does no
content reads and needs no CORS rule. Its own toolbar shows whether live data
arrives, returns to the record and opens it in the standalone kiosk. Without a
handshake within five seconds, the kiosk runs standalone from its URL. Editing
on the screen is not supported; the form is where content is edited.

## Backend boundaries

This static deployment does **not** copy Next.js API routes, server credentials,
Adobe Commerce carts/payments, or the AI barista. Commerce items show snapshot
availability; adding one explains that Commerce is not connected. SC-only items
can be added to an in-memory demo basket; checkout is disabled and no order is
submitted. The AI sheet explains its missing backend. There is no service worker
or persistent draft cache.

## Development

AEM deployment remains buildless: the generated browser bundle is committed with
the app. Source maintenance uses development-only npm dependencies:

```sh
npm ci
npm run build:kiosk
npm run check:kiosk
npm test
npm run lint
```

After editing `tools/kiosk/`, regenerate `scripts/kiosk.bundle.js` and its linked
license notices. Do not edit the generated bundle by hand. The original source
is adapted under `tools/kiosk/`; Next.js is not deployed or required at runtime.
Serve this directory with any static HTTP server for standalone local testing,
or use the AEM CLI below to exercise the generated AEM page shell.

`data/kiosk-provenance.json` records captured display assets and snapshot hashes.
Fonts carry their original OFL notices; the generated bundle includes dependency
license notices. The upstream app has no declared license: its source is reused
at the request of the user who provided it; no broader redistribution license is
asserted. The boilerplate's license does not relicense upstream application assets.

## Environments
- Preview: https://main--frescopa-kiosk-demo--kozmaadrian.aem.page/
- Live: https://main--frescopa-kiosk-demo--kozmaadrian.aem.live/

## AEM documentation

Before using the aem-boilerplate, we recommend you to go through the documentation on https://www.aem.live/docs/ and more specifically:
1. [Developer Tutorial](https://www.aem.live/developer/tutorial)
2. [The Anatomy of a Project](https://www.aem.live/developer/anatomy-of-a-project)
3. [Web Performance](https://www.aem.live/developer/keeping-it-100)
4. [Markup, Sections, Blocks, and Auto Blocking](https://www.aem.live/developer/markup-sections-blocks)

## Installation

```sh
npm i
```

## Linting

```sh
npm run lint
```

## Local development

1. Create a new repository based on the `aem-boilerplate` template
1. Add the [AEM Code Sync GitHub App](https://github.com/apps/aem-code-sync) to the repository
1. Install the [AEM CLI](https://github.com/adobe/helix-cli): `npm install -g @adobe/aem-cli`
1. Start AEM Proxy: `aem up` (opens your browser at `http://localhost:3000`)
1. Open the `frescopa-kiosk-demo` directory in your favorite IDE and start coding :)
