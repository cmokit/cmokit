# @cmokit/content

The content server, as a Cloudflare Worker. It is the remote MCP server behind the `cmokit`
plugin: it serves the plugin's one hosted address at `/mcp`, as the customer chosen at sign-in, and
each customer's own path, `/customers/<slug>/mcp`; each customer has a Durable Object of its own
that keeps the brand context's versions, the promotable things with their goals, the pieces with their tracked links
and signals, the experiments' decision records, and the customer's sealed connections. It runs no model; every model step runs in the
person's own Claude.

- **Tools:** `account_status`, `brand_read`, `brand_change`, `brand_history`, `offers_list`,
  `piece_save`, `pieces_list`, `experiment_save`, `experiments_list`, `results_read`, `funnel_read`, `waitlist_list`, `waitlist_activate` and
  `waitlist_decline`, over Streamable HTTP with no session.
- **Cards:** with the pages the package's build writes to `dist/apps/` passed in as `apps`, the
  waitlist tools show the waitlist as an MCP Apps card in Claude: the five most engaged waiting
  people to activate together, and the whole list full screen to filter, search, sort and activate
  or decline one by one (ADR-0049). Without them the tools answer in text.
- **Account page:** with the renderer the build writes to `dist/apps/portal.js` passed in as
  `portal`, the account page is React rendered on the server and hydrated by `/portal.js`, its forms
  posting to the server's routes (ADR-0051). Without it the account page answers 503.
- **Sign-in:** it checks bearer tokens issued for its own audience by CMOKit's issuer, which it
  names in its Protected Resource Metadata, and issues none. A person must be a user of the customer
  the path names, or, at `/mcp`, of the customer their sign-in chose.
- **Connections:** a calendar key is entered on a one-time page of the server's own, never in the
  chat, checked with the platform, and kept sealed with AES-GCM.
- **Tracked links:** each piece's link is its destination with `utm_source`, `utm_medium`,
  `utm_campaign` (the promoted thing) and `utm_content` (the piece).
- **Results:** registrations, check-ins and revenue per piece are read from Luma by `utm_content`.
  No guest's name or address is kept or returned.
- **Export and erase:** everything a customer has, as JSON and Markdown, and deleted on request.

A deployment's Worker:

```ts
import { createContentWorker, issuerTokens } from '@cmokit/content/worker';

const { worker, Customer, Access } = createContentWorker({ tokens: issuerTokens });

export { Customer, Access };
export default worker;
```

`issuerTokens` checks each token with `@cmokit/issuer`'s Worker over the `ISSUER` service binding.
`Access` is the entrypoint the lifecycle's `PRODUCT` binding names, which makes a customer at its
first checkout and gives or revokes its access (ADR-0017). A person whose proven email address is
in `ACTIVATED_EMAILS`, or who was activated on the waitlist of the brand `WAITLIST_CUSTOMER` names,
becomes CMOKit's customer at their first call, with no checkout: the server makes their first
brand, with them as its first user. On the account page they add more brands (ADR-0042), and each
brand runs a waitlist of its own: its users list the brand's site addresses, paste the form the
page gives them into any page on those sites, which posts to `/join/<brand>`, and activate people
from the ranked list (ADR-0043). With `TERMS_URL` set, each user
accepts the beta terms by ticking a box at sign-in, recorded with the customer at their first call,
or, if their connection is older than the box, on a one-time page before using anything but
`account_status` (ADR-0047). The
Worker's bindings, variables and secrets are in the
[deployment reference](../../docs/reference/deployment.md).
