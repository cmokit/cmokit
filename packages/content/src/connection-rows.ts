/**
 * The rows of Home's Connections section (ADR-0019): one per connection the server offers, each with
 * its status and the one step it has, Connect or Disconnect. Both open the connection's own page, at
 * connectPath,
 * which explains a Connect and asks once before a Disconnect, so Home itself changes nothing.
 */

/** The connections that have a page of their own on the account page (ADR-0019, ADR-0045, ADR-0054). */
export type Connects = 'events' | 'instagram' | 'meta';

/** The account page's path for a connection's page: the link account_status gives, and each row's button opens. */
export function connectPath(vendor: Connects, slug: string): string {
  return `${PAGES[vendor]}?b=${encodeURIComponent(slug)}`;
}

/** Each connection's page, a fixed path, so no address is made from what the page was given. */
const PAGES: Record<Connects, string> = {
  events: '/events/connect',
  instagram: '/instagram/connect',
  meta: '/meta/connect',
};

export interface ConnectionRow {
  vendor: Connects;
  /** The connection's name as the person knows it. */
  label: string;
  /** Whether it is connected, and as what. */
  state: string;
  connected: boolean;
}

export interface ConnectionsShown {
  /** Instagram, when this server has the Meta app (ADR-0045): the account's handle, without its @, or null. */
  instagram?: { handle: string | null };
  /** Meta ads, when the Meta app has its ads configuration (ADR-0054): the ad accounts' names, or null. */
  meta?: { adAccounts: string[] | null };
  /** The event platform, which only a brand that sells events connects (ADR-0019). */
  events: { label: string; name: string | null };
}

/** Names joined as a sentence lists them: "A", "A and B", "A, B, and C". */
export function listed(names: readonly string[]): string {
  if (names.length < 3) return names.join(' and ');
  return `${names.slice(0, -1).join(', ')}, and ${names.slice(-1).join('')}`;
}

/** Each connection's row, Instagram first, then Meta ads, then the event platform. */
export function connectionRows(shown: ConnectionsShown): ConnectionRow[] {
  const rows: ConnectionRow[] = [];
  const { instagram, meta, events } = shown;
  if (instagram) {
    const { handle } = instagram;
    rows.push({
      vendor: 'instagram',
      label: 'Instagram',
      state: handle === null ? 'Not connected' : `Connected as @${handle}`,
      connected: handle !== null,
    });
  }
  if (meta) {
    const { adAccounts } = meta;
    rows.push({
      vendor: 'meta',
      label: 'Meta ads',
      state:
        adAccounts === null
          ? 'Not connected'
          : adAccounts.length === 0
            ? 'Connected, but Meta shared no ad account'
            : `Connected, ad account${adAccounts.length === 1 ? '' : 's'} ${listed(adAccounts)}`,
      connected: adAccounts !== null,
    });
  }
  rows.push({
    vendor: 'events',
    label: events.label,
    state:
      events.name === null
        ? 'Not connected. Only for brands that sell events.'
        : `Connected as ${events.name}`,
    connected: events.name !== null,
  });
  return rows;
}
