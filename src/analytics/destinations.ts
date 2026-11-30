import type { LegacyAnalytics } from '../compat/legacy/globals';
import type { Engine } from '../engine/engine';
import type { EngineEvent } from '../engine/events/bus';
import type { Skip } from '../engine/tracking';

type Switch = { enabled?: boolean; blockedEvents?: string[] } | undefined;

/** Starts the `dl_*` data layer (compat/analytics, wired in by the chunk entry); returns its exit-intent handler. */
export type DataLayerStart = (
  engine: Engine,
  options: { apiKey: string; version: string; dataLayer: boolean; blocked?: string[] },
) => (e: EngineEvent) => void;

interface DestinationsConfig {
  gtm?: Switch;
  ga4?: Switch;
  meta?: Switch & { storeName?: string };
  rudderstack?: Switch;
}

/** Where tracking events go: each built-in destination, on or off. */
export interface Destinations {
  gtm: boolean;
  ga4: boolean;
  meta: boolean;
  rudderstack: boolean;
  storeName?: string;
  /** What each destination leaves out: names off `window.dataLayer`, tracking events off a vendor. */
  blocked?: { dataLayer?: string[]; ga4?: Skip; meta?: Skip; rudderstack?: Skip };
}

/** `destinations.<name>.blockedEvents`: the tracking events, by name, that destination leaves out. */
const blockedEvents = (names: unknown): string[] =>
  Array.isArray(names) ? names.filter((name): name is string => typeof name === 'string') : [];

const skipEvents = (names: string[]): Skip | undefined =>
  names.length
    ? ({ event_type }) => (names.includes(event_type) ? { name: event_type, reason: 'in blockedEvents' } : undefined)
    : undefined;

const defined = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v)) as Partial<T>;

/** `nextConfig.analytics.destinations`, over what the 0.4.x options asked for. GTM is on unless turned off. */
export function readDestinations(
  legacy: Partial<Pick<LegacyAnalytics, 'dataLayer' | 'meta' | 'rudderstack' | 'storeName'>> = {},
) {
  const win = window as unknown as { nextConfig?: { analytics?: { destinations?: DestinationsConfig } } };
  const config = win.nextConfig?.analytics?.destinations ?? {};
  const storeName = config.meta?.storeName ?? legacy.storeName;
  const destinations: Destinations = {
    gtm: config.gtm?.enabled ?? legacy.dataLayer !== false,
    ga4: config.ga4?.enabled === true,
    meta: config.meta?.enabled ?? legacy.meta === true,
    rudderstack: config.rudderstack?.enabled ?? legacy.rudderstack === true,
    ...(storeName && { storeName }),
  };
  const gtm = blockedEvents(config.gtm?.blockedEvents);
  const blocked: Destinations['blocked'] = defined({
    dataLayer: gtm.length ? gtm : undefined,
    ga4: skipEvents(blockedEvents(config.ga4?.blockedEvents)),
    meta: skipEvents(blockedEvents(config.meta?.blockedEvents)),
    rudderstack: skipEvents(blockedEvents(config.rudderstack?.blockedEvents)),
  });
  return Object.keys(blocked).length ? { ...destinations, blocked } : destinations;
}

/**
 * Starts the `dl_*` data layer, which is always on (`gtm` only decides `window.dataLayer`), and loads the
 * chunk of each other destination that is on; one that is off never loads. Returns the data layer's
 * exit-intent handler, for the caller to run in event order.
 */
export function startDestinations(
  engine: Engine,
  destinations: Destinations,
  options: { apiKey: string; version: string },
  startDataLayer: DataLayerStart,
): (e: EngineEvent) => void {
  const { blocked = {} } = destinations;
  const exitIntent = startDataLayer(engine, { ...options, dataLayer: destinations.gtm, blocked: blocked.dataLayer });
  if (destinations.ga4) void import('../destinations/ga4').then((m) => m.startGa4(engine, { skip: blocked.ga4 }));
  if (destinations.meta)
    void import('../destinations/meta').then((m) =>
      m.startMeta(engine, { storeName: destinations.storeName, skip: blocked.meta }),
    );
  if (destinations.rudderstack)
    void import('../destinations/rudderstack').then((m) =>
      m.startRudderStack(engine, { apiKey: options.apiKey, skip: blocked.rudderstack }),
    );
  return exitIntent;
}
