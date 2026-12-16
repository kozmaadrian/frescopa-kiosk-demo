import { defaultScreen, parseScreen, SCREENS, type ScreenName, type ScreenRecord } from './a2ui';

export type Screens = Record<ScreenName, ScreenRecord & { fromAem: boolean }>;

export function screensFromRecords(records: {
  path: string; data?: unknown; metadata?: { schemaName?: string };
}[]): Screens {
  return Object.fromEntries(SCREENS.map((name) => {
    const record = records.find(({ path, metadata }) => path === `/kiosk/${name}`
      || (metadata?.schemaName === 'kiosk-screen' && path.endsWith(`/${name}`)));
    const screen = record ? parseScreen(record.path, record.data) : null;
    return [name, { ...(screen ?? defaultScreen(name)), fromAem: Boolean(screen) }];
  })) as Screens;
}

export function screensWithDrafts(screens: Screens, drafts: Map<string, Record<string, unknown>>): Screens {
  if (!drafts.size) return screens;
  return Object.fromEntries(Object.entries(screens).map(([name, screen]) => {
    const entry = [...drafts].find(([path]) => path === screen.path || path.endsWith(`/${name}`));
    const parsed = entry ? parseScreen(entry[0], entry[1]) : null;
    return [name, parsed ? { ...parsed, fromAem: true } : screen];
  })) as Screens;
}
