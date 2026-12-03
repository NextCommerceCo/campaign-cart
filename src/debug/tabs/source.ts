import { type Attribution, buildAttribution, eventAttribution, type Visit } from '../../engine/visit/attribution';
import { isAttributionParam, trackingIgnored } from '../../engine/visit/params';
import { plural } from '../ui/view';

export type From = 'landing' | 'page' | 'earlier' | 'cookie' | 'visit';
export type Group = 'campaign' | 'click' | 'affiliate' | 'visit';

export interface SourceParam {
  key: string;
  value: string;
  group: Group;
  from: From;
  /** The landing URL's value, when a later page replaced it. */
  was?: string;
  note?: string;
  order: boolean;
  events: boolean;
}

export interface SourceStep {
  label: string;
  detail: string;
  tone: 'done' | 'warn' | 'off';
}

export interface Source {
  headline: string;
  /** How the tab arrived: an ad click (a platform's click id), a link with UTMs, a referral or a direct visit. */
  entry: 'Ad click' | 'Campaign link' | 'Referral' | 'Direct';
  platforms: string[];
  params: SourceParam[];
  unset: string[];
  steps: SourceStep[];
  ignored: boolean;
}

export interface SourceInput {
  params: Record<string, string>;
  landing?: Visit;
  current: string;
  attribution: Attribution;
  cookie: (name: string) => string | undefined;
}

const GROUPS: Array<[Group, RegExp]> = [
  ['campaign', /^utm_\w+$/],
  ['click', /^(gclid|gbraid|wbraid|fbclid|ttclid|msclkid|clickid|evclid)$/],
  ['affiliate', /^(affid|aff|sub\d|subaffiliate\d)$/],
];
const UTMS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
const PLATFORMS: Array<[RegExp, string]> = [
  [/^(gclid|gbraid|wbraid)$/, 'Google Ads'],
  [/^(fbclid|_fbc)$/, 'Meta'],
  [/^_axeid$/, 'AppLovin'],
  [/^ttclid$/, 'TikTok'],
  [/^msclkid$/, 'Microsoft Ads'],
  [/^evclid$/, 'Everflow'],
];

type Flat = Record<string, unknown>;
const onOrder = ({ metadata, ...fields }: Attribution): Flat => ({ ...metadata, ...fields });
const onEvents = (a: Attribution): Flat => ({ ...eventAttribution(a) });
const built = (params: Record<string, string>) => buildAttribution({ params }, undefined, 0);

const groupOf = (key: string) => GROUPS.find(([, test]) => test.test(key))?.[0];
const parse = (url = '') => {
  try {
    return new URL(url);
  } catch {
    return undefined;
  }
};
const query = (url?: string) => parse(url)?.searchParams ?? new URLSearchParams();
const host = (url?: string) => parse(url)?.hostname ?? '';
const path = (url?: string) => parse(url)?.pathname ?? '';

/** Whether `key=value` fills a field of `shape` that the real attribution holds with the same value. */
const reaches = (key: string, value: string, shape: (a: Attribution) => Flat, real: Flat) => {
  const empty = shape(built({}));
  return Object.entries(shape(built({ [key]: value }))).some(([f, v]) => v !== empty[f] && real[f] === v);
};

/** The URL's attribution params: where each came from and whether it reached the order and the events. */
const fromUrl = (input: SourceInput, order: Flat, events: Flat): SourceParam[] => {
  const landed = query(input.landing?.landingPage);
  const here = query(input.current);
  return Object.entries(input.params).flatMap(([key, value]): SourceParam[] => {
    const group = groupOf(key);
    if (!group || !isAttributionParam(key)) return [];
    const was = landed.get(key) ?? undefined;
    return [
      {
        key,
        value,
        group,
        from: was === value ? 'landing' : here.get(key) === value ? 'page' : 'earlier',
        ...(was !== undefined && was !== value && { was }),
        order: reaches(key, value, onOrder, order),
        events: reaches(key, value, onEvents, events),
      },
    ];
  });
};

/** A pixel cookie, its `metadata` key on the order, and its field on the landing visit and the events. */
const COOKIES: Array<[name: string, metadata: string, visit?: 'fbc' | 'fbp']> = [
  ['_fbc', 'fb_fbc', 'fbc'],
  ['_fbp', 'fb_fbp', 'fbp'],
  ['_axeid', 'ax_aleid'],
  ['_axart', 'ax_alart'],
  ['_axwrt', 'ax_axwrt'],
];

const fromCookies = ({ landing, cookie }: SourceInput, order: Flat, events: Flat) =>
  COOKIES.flatMap(([name, metadata, visit]): SourceParam[] => {
    const read = visit && landing?.[visit];
    const value = read || cookie(name);
    if (!value) return [];
    return [
      {
        key: name,
        value,
        group: 'click',
        from: 'cookie',
        ...(visit && !read && { note: 'Set after the landing page read it' }),
        order: order[metadata] === value,
        events: !!visit && events[visit] === value,
      },
    ];
  });

const fromVisit = ({ landing, attribution }: SourceInput, order: Flat, events: Flat): SourceParam[] =>
  (
    [
      ['landing', path(landing?.landingPage), 'landing_page'],
      ['referrer', host(landing?.referrer), 'referrer'],
      ['funnel', attribution.funnel ?? '', 'funnel'],
    ] as const
  )
    .filter(([, value]) => value)
    .map(([key, value, field]) => ({
      key,
      value,
      group: 'visit',
      from: 'visit',
      order: !!order[field],
      events: !!events[field],
    }));

/** Captured on the landing URL, kept in the tab, carried on this URL, recorded on the order. */
function steps(input: SourceInput, carried: SourceParam[], rows: SourceParam[]): SourceStep[] {
  const landed = query(input.landing?.landingPage);
  const here = query(input.current);
  const captured = [...landed.keys()].filter((k) => groupOf(k));
  const lost = captured.filter((k) => !(k in input.params));
  const notHere = carried.filter((r) => !here.has(r.key)).map((r) => r.key);
  const notRecorded = rows.filter((r) => !r.order).map((r) => r.key);
  return [
    captured.length
      ? {
          label: 'Captured',
          detail: `${plural(captured.length, 'param')} on ${path(input.landing?.landingPage)}`,
          tone: 'done',
        }
      : { label: 'Captured', detail: 'None on the landing URL', tone: 'off' },
    lost.length
      ? { label: 'Kept', detail: `Lost ${lost.join(', ')}`, tone: 'warn' }
      : carried.length
        ? { label: 'Kept', detail: `${plural(carried.length, 'param')} in this tab`, tone: 'done' }
        : { label: 'Kept', detail: 'Nothing to keep', tone: 'off' },
    notHere.length
      ? { label: 'Carried', detail: `Not on this URL: ${notHere.join(', ')}`, tone: 'warn' }
      : carried.length
        ? { label: 'Carried', detail: "On this page's URL", tone: 'done' }
        : { label: 'Carried', detail: 'Nothing to carry', tone: 'off' },
    notRecorded.length
      ? { label: 'On the order', detail: `Not recorded: ${notRecorded.join(', ')}`, tone: 'warn' }
      : { label: 'On the order', detail: 'All recorded', tone: 'done' },
  ];
}

export function readSource(input: SourceInput): Source {
  const { params, landing, attribution } = input;
  const order = onOrder(attribution);
  const events = onEvents(attribution);
  const carried = fromUrl(input, order, events);
  const rows = [...carried, ...fromCookies(input, order, events), ...fromVisit(input, order, events)];
  const referrer = host(landing?.referrer);
  const source = attribution.utm_source || referrer || 'direct';
  const medium = attribution.utm_medium || (referrer ? 'referral' : 'none');
  const affiliate = attribution.affiliate && `Affiliate ${attribution.affiliate}`;
  const platforms = [
    ...new Set([
      ...rows.flatMap((r) => PLATFORMS.filter(([test]) => test.test(r.key)).map(([, name]) => name)),
      ...(affiliate ? [affiliate] : []),
    ]),
  ];

  return {
    headline: `${source} / ${medium}${attribution.utm_campaign ? ` · ${attribution.utm_campaign}` : ''}`,
    entry: platforms.length ? 'Ad click' : attribution.utm_source ? 'Campaign link' : referrer ? 'Referral' : 'Direct',
    platforms,
    params: rows,
    unset: UTMS.filter((k) => !(k in params)),
    ignored: trackingIgnored(params),
    steps: steps(input, carried, rows),
  };
}

/** What a link's params would become: on the order, carried on links only, or neither. */
export function checkLink(href: string) {
  const url = parse(href);
  if (!url) return undefined;
  const params = Object.fromEntries(url.searchParams);
  const order = onOrder(built(params));
  const keys = Object.keys(params);
  const recorded = (k: string) => reaches(k, params[k]!, onOrder, order);
  return {
    order: keys.filter((k) => isAttributionParam(k) && recorded(k)),
    linksOnly: keys.filter((k) => isAttributionParam(k) && !recorded(k)),
    other: keys.filter((k) => !isAttributionParam(k)),
  };
}
