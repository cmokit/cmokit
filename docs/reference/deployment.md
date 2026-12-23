# Deployment reference

Everything a deployment supplies to CMOKit, beyond the reviewed configuration in `cmokit.config.ts`.
Secrets are set in the deploying environment's own secret store, such as a GitHub repository's
secrets, and are never committed.

## The edge Worker

| Name | Kind | Required | What it is |
|---|---|---|---|
| `CMOKIT_ORIGIN` | Worker variable | No | Where the site is fetched from. Leave it unset when the Worker is routed on the site's own domain. |
| `LIFECYCLE` | Service binding | When the site sends messages or sells a subscription | The site's lifecycle Worker, which the edge passes leads, unsubscribes, SendGrid's events and Stripe's events to. |

## The lifecycle Worker

| Name | Kind | Required | What it is |
|---|---|---|---|
| `LEADS` | Durable Object binding | Yes | Each lead's place in its sequence, in an object of its own, and the site's waitlist, in one more. |
| `SENDGRID_API_KEY` | Worker secret | To send messages | A SendGrid API key with Mail Send and Suppressions access. Until it is set, no lead enters a sequence and no activation message is sent; people still join a waitlist and can be activated. |
| `WAITLIST_KEY` | Worker secret | To read or activate a waitlist | A long random string a maintainer gives the `cmokit waitlist` command as `CMOKIT_WAITLIST_KEY`. Until it is set, the waitlist can be joined but not read or activated. |
| `SENDGRID_WEBHOOK_KEY` | Worker variable | To read SendGrid's events | The verification key of SendGrid's signed event webhook, which is public. Until it is set, the events are refused. |
| `STRIPE_SECRET_KEY` | Worker secret | To sell a subscription | A Stripe restricted key that can write Checkout Sessions and customer portal sessions and read subscriptions. Until it and `PRODUCT` are set, there is no checkout. |
| `STRIPE_WEBHOOK_SECRET` | Worker secret | To sell a subscription | The signing secret of the Stripe webhook endpoint. Until it is set, Stripe's events are refused. |
| `PRODUCT` | Service binding | To sell a subscription | The product's Worker, at its `Access` entrypoint, which gives and revokes a customer's access. For hosted CMOKit, the content server's Worker. |

SendGrid's event webhook posts to `https://<the site's domain>/_cmokit/leads/events`, with signing
turned on and the delivered, open, click, bounce, dropped, spam report, unsubscribe and group
unsubscribe events selected.

A product that sells a subscription names its Stripe price and trial in `cmokit.config.ts`, as
`subscription: { trialDays, stripe: { price } }`; the price is made in Stripe. Stripe's webhook posts
to `https://<the site's domain>/_cmokit/subscriptions/events`, with the
`customer.subscription.created`, `.updated`, `.deleted`, `.paused` and `.resumed` events selected.
The customer portal is turned on in Stripe's settings.

A site with a waitlist names it in `cmokit.config.ts`, as
`waitlist: { event, template, link, referral }`: the conversion event that joins it, the activation
message's template, the link that message gives, and the referral parameter, `ref` unless set. The
edge answers a join with the person's referral link: the page they joined on, with every query
parameter it had, carrying their own code. A product the site sells asks the lifecycle,
over its service binding, whether an address is activated.

## The content server Worker

The hosted content service runs it on CMOKit's own account; a self-hoster deploys the same Worker
from `@cmokit/content`.

| Name | Kind | Required | What it is |
|---|---|---|---|
| `CUSTOMERS` | Durable Object binding | Yes | Each customer's records, in an object of its own, named by the slug in the customer's address. |
| `ISSUER_URL` | Worker variable | Yes | The issuer's address, named in the server's Protected Resource Metadata. |
| `AUDIENCE` | Worker variable | Yes | The audience the issuer issues the content server's tokens for, the server's own `https://<host>/mcp`. A token for any other audience is refused. |
| `ISSUER` | Service binding | Yes | The issuer's Worker, which checks each token and knows each person's customers. |
| `LIFECYCLE` | Service binding | To sell a subscription | The lifecycle Worker that makes checkout and portal links. Without it, a person with no customer is told to ask whoever runs it to add them. |
| `CREDENTIAL_KEY` | Worker secret | Yes | 32 random bytes, as base64, that seal every customer's credentials, such as an event calendar's key. Rotating it means re-sealing each stored credential, which nothing does yet, so until then a new key means asking each customer to connect again. |
| `ACTIVATED_EMAILS` | Worker variable | No | Email addresses activated without a checkout, as in a closed beta, separated by commas or spaces. A signed-in person whose proven address is one of them, or who was activated on the waitlist of the brand `WAITLIST_CUSTOMER` names, becomes CMOKit's customer at their first call, with a first brand made for them. |
| `TERMS_URL` | Worker variable | For a closed beta | Where the beta terms are published, the same as the issuer's. Hosted CMOKit sets it in `hosted/content/wrangler.jsonc`. Their version is read from the page's line "Version …", again every five minutes, so publishing new terms needs no deploy. When it is set, a person who accepted that version at sign-in is recorded as accepting it at their first call (ADR-0047). A user who has not accepted it, such as one whose connection is older than the box, is offered only `account_status`, whose link opens the page to accept them. A new version is accepted again. |
| `WAITLIST_CUSTOMER` | Worker variable | No | The slug of CMOKit's own brand, shown on its account page as "Brand". A person a user of that brand activates on its waitlist becomes CMOKit's customer at their first call (ADR-0043). Every brand has a waitlist of its own; only this one's lets people use CMOKit. Its users are offered no account delete, since deleting would delete this waitlist (ADR-0053). |
| `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET` | Variable, secret | For Connect Instagram | The app ID and app secret, from App settings > Basic, of a Meta app with the Instagram product's API setup with Unified login (ADR-0045). |
| `INSTAGRAM_CONFIG_ID` | Variable | For Connect Instagram | The ID of that app's Facebook Login for Business configuration. The app's Valid OAuth Redirect URIs must include `<APP_URL>/instagram/callback`. Without it and the two above, no brand is offered Connect Instagram and the waitlist form has no Instagram step. |
| `JOINS` | Rate limit binding | No | A Workers rate limit, keyed by the visitor's address, that slows joins to every brand's waitlist at `/join/<brand>`. Without it, joins are not slowed. |
| `APP_URL` | Worker variable | No | Where the account page is served, as `https://app.cmokit.ai`, at a route of this Worker (ADR-0041). It needs the `ISSUER` binding and the issuer's own `APP_URL`. Without it, no account page is served. |

A customer's credentials are not among these: each is entered by the customer on a one-time page of
the content server and kept sealed in that customer's object.

## The issuer Worker

The hosted service runs it beside the content server; a self-hoster deploys the same Worker from
`@cmokit/issuer`. It needs the compatibility flags `global_fetch_strictly_public`, for Better Auth to
fetch a client's metadata document, and `nodejs_compat`, for Better Auth's use of Node's
`AsyncLocalStorage`. Each sign-in provider's app sends people
back to `<ISSUER_URL>/callback`; a provider whose two values are not set is not offered.

| Name | Kind | Required | What it is |
|---|---|---|---|
| `DB` | D1 database | Yes | Better Auth's people, ways in, sessions, clients, consents and hashed tokens, and each person's brands (ADR-0035). The issuer makes its tables on first use. |
| `CREDENTIAL_KEY` | Worker secret | Yes | The content server's secret of the same name. Better Auth's secret, which signs its cookies and each sign-in's steps, is derived from it, so changing it signs everyone out of a sign-in under way. |
| `ISSUER_URL` | Worker variable | Yes | The issuer's own address. |
| `AUDIENCE` | Worker variable | Yes | The content server's `AUDIENCE`, the one audience the issuer issues tokens for. |
| `EMAIL` | Send email binding | For email codes | Cloudflare Email Sending, allowed to send only from `MAIL_FROM` (ADR-0080). |
| `MAIL_FROM` | Worker variable | For email codes | The address codes come from, on a domain set up for Email Sending in its Cloudflare zone. |
| `APP_URL` | Worker variable | For the account page | The content server's `APP_URL`. The issuer allows `<APP_URL>/callback` as a redirect only when it is set (ADR-0041). |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Variable, secret | For Google | A Google OAuth client. |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | Variable, secret | For GitHub | A GitHub OAuth app. |
| `META_APP_ID`, `META_APP_SECRET` | Variable, secret | For Meta | A Meta app with Facebook Login. |
| `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET` | Variable, secret | For Instagram | The content server's of the same names. |
| `INSTAGRAM_CONFIG_ID` | Variable | For Instagram | The ID of a Facebook Login for Business configuration of that app's, made for sign-in. The app's Valid OAuth Redirect URIs must include `<ISSUER_URL>/callback`. With it and the two above, the sign-in screen leads with Continue with Instagram (ADR-0048). Until App Review passes, only people with a role on the Meta app can sign in this way. |
| `TERMS_URL` | Worker variable | For a closed beta | The content server's of the same name, set in `hosted/issuer/wrangler.jsonc` for hosted CMOKit. When it is set, a person whose account has not accepted the version the page names of the beta terms is asked to accept it once signed in, and the token carries the version accepted (ADR-0047). |

## The deploy

| Name | Kind | Required | What it is |
|---|---|---|---|
| `CLOUDFLARE_ACCOUNT_ID` | Variable | Yes | The Cloudflare account the Workers deploy to. |
| `CLOUDFLARE_API_TOKEN` | Secret | Yes | A Cloudflare API token from the "Edit Cloudflare Workers" template. |
| `SENDGRID_API_KEY` | Secret | To send messages | Deployed as the lifecycle Worker's secret of the same name. |
| `SENDGRID_WEBHOOK_KEY` | Variable | To read SendGrid's events | Deployed as the lifecycle Worker's variable of the same name. |
| `WAITLIST_KEY` | Secret | For a waitlist | Deployed as the lifecycle Worker's secret of the same name. |
| `POSTHOG_PERSONAL_API_KEY` | Secret | To sync experiments | A PostHog personal API key scoped to the project, with `experiment:write`, `feature_flag:write`, `query:read` and `experiment_saved_metric:read`. Read only by the `cmokit` command and its MCP server, never by the edge. |

The `cmokit experiments` commands also need `analytics.posthog.project` in `cmokit.config.ts`: the project's
id, which is not a secret. The `cmokit waitlist` command reads the lifecycle's `WAITLIST_KEY` from
`CMOKIT_WAITLIST_KEY` on the maintainer's own machine; the deploy does not need it.

## The hosted deploy

The `deploy-hosted` workflow in this repository deploys hosted CMOKit's issuer and content server
from `hosted/` once CI passes on a push to `main`, or when a maintainer runs it. It deploys the watch
first, the tail Worker both send their events to, which keeps a year of logs in the locked bucket
`cmokit-logs` (ADR-0084). Each Worker version is
tagged with the commit it was built from. A commit is skipped when the deploy workflow changed after it,
or a later commit already passed CI, since the later commit's deploy ships it too (ADR-0066). Each Worker has a custom
domain, `auth.cmokit.ai` and `mcp.cmokit.ai`, and the content server also serves the account page at
`app.cmokit.ai`, so the first deploy creates their DNS records. It
reads these from the repository's `production` environment, which only `main` can deploy from; [Set
up hosted CMOKit](../how-to/set-up-hosted-cmokit.md) says how to get each one.

| Name | Kind | Required | What it is |
|---|---|---|---|
| `CLOUDFLARE_ACCOUNT_ID` | Variable | Yes | CMOKit's own Cloudflare account. |
| `CLOUDFLARE_API_TOKEN` | Secret | Yes | A Cloudflare API token from the "Edit Cloudflare Workers" template, for the account and the `cmokit.ai` zone, with the account permission D1 Edit added, so the deploy can create the issuer's database. |
| `CREDENTIAL_KEY` | Secret | Yes | Deployed as the content server's and the issuer's secret of the same name. |
| `ACTIVATED_EMAILS` | Variable | For the closed beta | Deployed as the content server's variable of the same name. |
| `WAITLIST_CUSTOMER` | Variable | For the closed beta | Deployed as the content server's variable of the same name. |
| `ALERT_EMAIL` | Variable | To be emailed on failures | Deployed as the watch's `ALERT_TO`: the address emailed when a hosted Worker fails, at most once in 15 minutes (ADR-0084). Without it, logs are still kept. |
| `INSTAGRAM_APP_ID`, `INSTAGRAM_CONFIG_ID`, `INSTAGRAM_APP_SECRET` | Variables, secret | For Connect Instagram | Deployed as the content server's of the same names; the app ID and secret also as the issuer's. |
| `INSTAGRAM_SIGN_IN_CONFIG_ID` | Variable | For Sign in with Instagram | Deployed as the issuer's `INSTAGRAM_CONFIG_ID`. |
| `SENDGRID_API_KEY` | Secret | For email codes | Deployed as the issuer's secret of the same name. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Variable, secret | For Google | Deployed as the issuer's of the same names. |
| `GH_CLIENT_ID`, `GH_CLIENT_SECRET` | Variable, secret | For GitHub | Deployed as the issuer's `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`, since GitHub reserves names that start with `GITHUB_`. |
| `META_APP_ID`, `META_APP_SECRET` | Variable, secret | For Meta | Deployed as the issuer's of the same names. |

The issuer's records from before Better Auth were copied into its database and are gone: its
`Identity` and `Person` classes are deleted by its configuration's second migration, and after both
deploys the workflow deletes the old OAuth library's namespace, `cmokit-issuer-oauth-kv`, if it is
still there (ADR-0035).

The issuer's `ISSUER_URL`, `AUDIENCE`, `MAIL_FROM` and `APP_URL`, and the content server's
`ISSUER_URL`, `AUDIENCE` and `APP_URL`, are in their `wrangler.jsonc`. The content server's `LIFECYCLE` binding names
`cmokit-site-lifecycle`, the lifecycle Worker of CMOKit's own site, which binds back to its `Access`
entrypoint as `PRODUCT`. Neither can be deployed first with the other's binding, so until that Worker
exists, the workflow deploys the content server without `LIFECYCLE`, and running it again once the
site is deployed adds it.

The content server's Worker is `cmokit`, and every customer's records are its Durable Object class
`Customer`. Before either Worker deploys, the workflow reads the content server's configuration as
Wrangler reads it, and stops if deploying it would delete, rename or move `Customer`, change its
storage, rename the Worker or bind the class elsewhere (`scripts/customers-snapshot.ts before`). Before
each deploy the workflow saves a snapshot of the class's namespace and objects from
Cloudflare's API, and after it checks that the namespace is the same one and that every object is
still there with its data, and stops if not. The API token's Workers permission covers reading them.

Before the content server's deploy, the workflow makes the R2 bucket `cmokit-backups` if it is
missing, with a lock rule, `nightly`, that keeps every object from being changed or deleted for 90
days, and a lifecycle rule, `backups-expire`, that deletes each after 91. The content server binds it
as `BACKUPS`, and its cron trigger at 07:00 UTC writes each night's backup there (`NFR-07`). The "Edit
Cloudflare Workers" template's R2 permission covers making the bucket and its rules. The content
server's restore path lets in only a bearer of the operator token, which it derives from
`CREDENTIAL_KEY`, as each workflow that calls the path derives it on its runner
(`scripts/operator-token.ts`), so the token is never stored anywhere. The deploy also makes the private R2 bucket `cmokit-media` if it is missing, with no lock or
lifecycle rule, and the content server binds it as `MEDIA`: it holds the marketing clips the
`record-clips` workflow records (ADR-0058), which the account page serves only to the brand's users.
It makes the R2 bucket `cmokit-evidence` the same way, with a lock rule, `drills-locked`, that keeps
every object for 400 days, and a lifecycle rule, `drills-expire`, that deletes each after 401; the
content server binds it as `EVIDENCE`, and keeps each restore drill's result there (`NFR-07`).
The `restore` and `record-clips` workflows run in the same `production` environment, and give
`CREDENTIAL_KEY` only to the step that derives the operator token; how to run it is in `docs/how-to/restore-a-brand.md`. Before the content server deploys,
the deploy takes a restore point of every brand through the same path, with the operator token it
derives the same way, and stops if the path refuses.

A site that sells a subscription also sets the secrets `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`
for its own deploy, which deploys them as the lifecycle Worker's secrets of the same names.
