# CMOKit — Working Agreement

Rules are binding. Each cites the decision record holding its reasoning; read it before proposing a
change. Index: `docs/decisions/README.md`. If a task appears to require breaking a rule, stop and ask.

## Documentation

`docs/decisions/` holds decision records in [MADR 4.0.0](https://adr.github.io/madr/). `CLAUDE.md`
files hold the rules; the records hold the reasoning. Read the cited record before proposing a change
to a rule. Every kind of document has one home (ADR-0001).

**`CLAUDE.md` plus the decision records are the constitution.** A second rules document is a second
source of truth, and it diverges silently. Each new rule is a decision record plus a one-line rule
here that cites it.

**Only the maintainer accepts a record.** A new record starts `proposed` and stays there until the
maintainer accepts it, once what it decides is built, evaluated and run in production for a while.
Never change a record's status, never propose accepting one, and never put a status change in a
pull request with anything else; CI fails it. (`docs/decisions/README.md`, "Status of this corpus")

Derivation runs vision → requirements → decision records → these rules, and citation never runs
against it. Documents state what is true now.

## Names

Never name a real person, customer or business in requirements, decision records, plans, code,
tests, fixtures, commit messages or pull request text. Write the role instead: the owner, a
collaborator, a creator, a second brand, a maintainer. Tests and fixtures use made-up names (Ada,
Bob, Acme) and `example` domains. The legal notices and package authors name the copyright holder,
and nothing else does.

## Language and checks

Everything is TypeScript on Node 24 or later, written only in syntax Node can strip, so scripts run
with `node` directly. No second language without a record. `npm run check` type-checks and checks the
decision records and the package boundaries, and `npm test` runs every package's tests with Node's
test runner; CI runs both on every pull request. (ADR-0007)
The compiler runs `strict` with exact optional properties, no unused locals or parameters, explicit
`override`, a return on every path, no case fallthrough and checked index access. Never loosen one;
an unused parameter starts with `_`, and outside tests a value read by index is checked, not
asserted with `!`. (ADR-0007)
Prettier formats the code (`npm run format`), and `npm run check` fails on any file it would change.
Never format by hand or argue layout in a review. (ADR-0072)
`npm run lint` runs oxlint, type-aware, and fails when an area has more findings of a rule than
`scripts/lint-budget.json` allows. Never add a finding or raise a budget; when you fix some, run
`npm run lint:update` to lower it. Outside tests, no `any`, no non-null assertion, no file over 800
lines, no function over 120. (ADR-0073)
`npm run check:unused` runs knip, and fails on an unused file, export or dependency, or one used
without being listed. Delete what nothing uses; a new entry point (a card, a Worker, a script) gets
a line in `knip.json`. (ADR-0074)
The one exception is the cards Claude shows beside tools' results: React in TSX under
`packages/content/apps/`, built by Vite into one page each, with any logic a test needs in plain
`.ts` beside it. (ADR-0049)
Every card follows nine rules: one step and one main button that says what happens next; it shows
what is saved now, and an older copy says it was replaced and has no buttons; it says what a tap
changes before and after; finishing a step leads to the next and says who does it; approved work is
never lost without a warning; it is short in the chat, with reading and editing full screen; no false
errors or dead ends; plain words, only names users see. (ADR-0078)
A card calls a tool only through `callTool` in `apps/ui/call.ts`, which gives each tap one key on every
way it goes; the content server applies a key once and answers it again with the first answer.
(ADR-0081)
A card's tap address works once and lasts an hour: every answer to a tap carries the card's next
address, `callTool` sends a card's calls one at a time, and each tap CMOKit receives is one audit log
line that names the address by its id, never the token. (ADR-0089)
Anything that calculates (a time, an amount, a choice, a layout) lives in a plain function with unit
tests whose expectations are worked out from the inputs, never copied from one run. Browser, card and
Worker code only wires those functions up. `npm test` measures coverage and fails when an area falls
below its floor for lines, branches or functions in `scripts/coverage-floor.json`, when a source file
is loaded by no test and is not on that file's list, or when under 90% of a pull request's own lines
run in a test. Every area aims at 95% of lines and 90% of branches and functions. Floors only go up:
when coverage passes one, `npm run test:update` raises it. Never lower a floor or add a file to the
list without a maintainer's word. (ADR-0064)
Tests must check what a line decides, not only run it: CI mutates the lines a pull request changes in
`packages/*/src/` and fails when the tests kill under 80% of those mutants. `npm run mutation` runs it
locally; for each survivor it names, add or sharpen a test until it fails. (ADR-0076)
`npm run test:workers`, after `npm run build`, starts each deployed Worker from its own
`wrangler.jsonc` in Cloudflare's local runtime and tests it through its entry point; a new Worker
gets a test file in `test/workers/`, and outside services get stand-ins. (ADR-0075)
`npm run e2e` runs the recorded flows in `e2e/`: each card and the account page in Chromium, against
a local stack with a fictional demo brand and stand-ins for every outside service. It needs
`npm run build` first and Chromium (`npx playwright install chromium`). CI records them on every pull
request that changes code; a change to a card keeps its flow passing. The flows also hold the card
components' coverage to `scripts/browser-coverage-floor.json`; a new component gets a flow that shows
it. Never lower that floor without a maintainer's word. (ADR-0057)
Its `reel` project plays the marketing recorder's moments against the demo brand at 1080 by 1920; a
change to a card keeps every moment that shows it passing. (ADR-0058)

## Picking up work

The backlog is the repository's open issues: bugs, enhancements, systems improvements and
maintenance, ordered by the maintainer's `P1` to `P3`, which no one else sets. Pick up work with
`.claude/skills/pick-up-work/SKILL.md`, and file work with `.claude/skills/file-an-issue/SKILL.md`;
any agent reads them as plain Markdown. (ADR-0079)

## Pull requests

Open a pull request ready for review, never as a draft, once `npm run check` and `npm test` pass,
and stop. Merge only when a maintainer tells you to. (ADR-0038)
The reviewer (`.github/workflows/review.yml`) runs when the maintainer adds the `merge` label, and
weekly on Dependabot's updates. `REVIEW.md` is its procedure; `scripts/review-policy.ts` decides,
without reading any prose, whether a pull request may merge on its approval. It stays in shadow mode,
commenting only, until the maintainer sets `REVIEW_MODE` to `enforce`. (ADR-0038)
A change reaches `main` only through a pull request on which the one required check, All gates,
passed. A new gate is a job in `.github/workflows/ci.yml` listed in All gates' `needs`. A merged
pull request's branch is deleted; the repository deletes it on merge. (ADR-0065)

## Packages

`packages/*` are npm workspaces: `@cmokit/config` (a site's configuration and what the parts share),
`@cmokit/cli` (the `cmokit` command), `@cmokit/astro` (the Astro integration), `@cmokit/edge` (the
Worker), `@cmokit/lifecycle` (the lifecycle) and `create-cmokit` (the starter), each published on its
own, and `@cmokit/content` (the content server, the content plugin's connector) and `@cmokit/issuer`
(the issuer, sign-in), private and run only as hosted CMOKit. `@cmokit/edge` never depends on
`@cmokit/lifecycle`.
`@cmokit/config` has no dependencies and its entry imports no module of its own; what the parts
must agree on goes there, nothing depends on `@cmokit/cli`, and a package exports an entry point only
when something outside it imports it. (ADR-0088)
Each package's source is `src/`, built to `dist/` for publishing. Its exports name `src/` first under
the `cmokit-source` condition, which the repository's type check and tests use, so nothing is built
to be tested; CI builds the starter site against the built packages. (ADR-0011)
When CI passes on `main`, `.github/workflows/publish.yml` stages each new package version by trusted
publishing, then tags and releases it, and a maintainer approves each staged version under two-factor
authentication; the trusted publisher cannot publish directly. Nothing publishes from a laptop once
a package exists. (ADR-0002)
A change to what a published package ships adds a changeset (`npx changeset`; `--empty` when it needs
no release), and a breaking one is a minor while the packages are 0.x. A version moves only in a
release pull request that `npm run release` writes and that changes nothing else. (ADR-0070)
A change to an MCP tool or a published package's types regenerates `docs/contracts/` with
`npm run build && npm run contracts`, in the same pull request. (ADR-0071)
The cmokit plugin's manifest pins no version. (ADR-0022)

## Boundaries

- **CMOKit is a dependency, never a site.** No adopter's content, copy or design lives here; the
  starter is the one example site, and it holds only placeholder content. (ADR-0002)
- **No import cycles.** No package's modules, nor the cards', import each other in a cycle by imports
  that run; what two need goes in a module both import. (ADR-0086)
- **Handlers use the web-standard `Request` and `Response` only.** No Cloudflare- or host-specific API
  inside a handler; those belong in the adapters. Handlers are tested with Node's test runner, adapters
  under Wrangler. An edge handler never imports lifecycle code. (ADR-0003)
- **Everything runs on Cloudflare.** Edge and lifecycle work are Workers, and their only store is
  Durable Objects. CMOKit runs nowhere else. Edge work keeps no state. (ADR-0003, ADR-0006)
- **No request waits on another request's promise.** A Worker drops a promise that settles after the
  request that made it has ended, so anything kept between requests is a finished value, never work
  still under way.
- **Everything scales to zero.** No part of CMOKit is an always-on server or database. (ADR-0003)
- **Credits are CMOKit's ledger; money is the payment processor's.** Each customer's credit grants,
  usage and balance, in the product's units, are kept in a Durable Object of its own, written against
  a SQL interface and tested on Node's SQLite. None of CMOKit's storage is about money. Every action
  CMOKit takes on an event sets a state, so acting twice is acting once. No package depends on a
  database client. (ADR-0006, ADR-0012)
- **A variant is a page; the edge only chooses.** An experiment's variants are pages of the site, on
  whatever host or CMS it uses, and the experiments are configuration deployed with the edge. The
  edge stores no assignment: the experiments tool decides, the visitor's cookie remembers, and any
  failure serves the control unassigned. Agents always get the control and are never exposed.
  (ADR-0009)
- **The configuration runs experiments.** An experiment's plan and status live in CMOKit's
  configuration, and the deploy makes the experiments tool match; nothing is started or ended in the
  tool by hand. The tool's administrative key is read by the command line alone, never the edge.
  (ADR-0013)
- **A lead's messages are configuration.** A sequence and its messages live in the site's
  repository, and each lead's place in it in a Durable Object of its own; the sending service only
  sends, and keeps unsubscribes and suppressions. Its key is a Worker secret, never in a browser.
  (ADR-0014, ADR-0015)
- **A lead's key is the lifecycle's to make.** It is an HMAC of the address under a secret the
  lifecycle makes and keeps; the edge never makes one, and keeps it only in an `HttpOnly` cookie.
  (ADR-0077)
- **One identity.** The edge's visitor cookie is the analytics tool's distinct id, in the edge and the
  browser alike; the browser evaluates no flags and records no exposures. (ADR-0010)
- **No product-specific code.** A product's lifecycle is reached by configured calls to its published
  API, as an OAuth client, and through its identity provider by OpenID Connect or OAuth. Every call
  names the customer it acts on. (ADR-0004)
- **A product sends only usage.** Signed, aggregated usage events, naming user, customer and an
  idempotency key, are the only thing CMOKit accepts from a product. CMOKit debits them from the
  customer's ledger under their key and records them in analytics, and makes the configured calls
  when the balance falls low, is exhausted or is restored. (ADR-0005)
- **The content server acts on the brand each call names and runs no model.** A call at `/mcp` acts
  on the brand its `brand` argument names, or at `/customers/<slug>/mcp` on that brand, and on that
  brand's records alone, for a person the issuer's token names who is a user of it; a call it cannot
  place is refused, never guessed. The server checks tokens and issues none. No tool's input takes a
  credential: a key is entered on a one-time page and kept sealed in the customer's Durable Object, and
  events and guests are read from the event platform, never stored. (ADR-0016, ADR-0019, ADR-0029,
  ADR-0030, ADR-0032)
- **Schema changes are numbered migrations.** A brand's records (`MIGRATIONS` in customer.ts) and the
  issuer's tables (`MIGRATIONS` in the issuer's migrations.ts) change only by a new migration at the
  end; a shipped migration is never edited, and calls only its own frozen copies (`frozen.ts`), never
  live code. (ADR-0030, ADR-0035)
- **Paid promotion uses the platforms' APIs and the agent's own browser.** CMOKit's tools call only
  a platform's published API, with the brand's token. A step with no API is done in the browser of the
  agent the person runs CMOKit in, from the paid skill's guides, and confirmed by an API read. CMOKit
  runs no browser automation of its own, and no tool takes a card detail. (ADR-0054)
- **A person's Instagram logins use a user access token.** Signing in with Instagram and connecting a
  brand's Instagram use a user access token, which works on a phone; only Meta ads uses a system
  user's token. (ADR-0090)
- **Name things for the job, not the vendor.** A bought tool sits behind an interface named for what
  it does: experiments, analytics, messaging, payments. No handler names a tool; only the adapters and
  the Worker that wires them do. (`NFR-03`, ADR-0010, ADR-0012)

## Deployment

- **A merge deploys only once All gates pass on it.** Hosted CMOKit deploys the commit of `main` CI
  passed on, and each Worker version is tagged with that commit. (ADR-0066)
- **Every hosted Worker sends its events to the watch.** Each names `cmokit-watch` as its tail
  consumer, which keeps a year of log lines and emails on failures, so nothing it logs may hold a
  secret. (ADR-0084)

- **The environment reaches the Workers through variables and secrets alone.** CMOKit's reviewed
  configuration is bundled at deploy and holds no secret; everything else is a Worker variable or
  secret the deploy sets, read only by the adapters. Every one is listed in the deployment reference;
  changing the shape of that list needs a record. (ADR-0008)

## Secrets

Supplied by the deploying environment only. Never committed, logged, or sent to a browser. Never
passed through a model.
In a workflow, a secret goes to the steps that use it, never to a whole job. (ADR-0067)

## Dependencies and security

Every action is pinned to a commit SHA with its version in a comment; npm dependencies by the
lockfile; a tool a workflow installs by its exact version. Dependabot proposes updates. (ADR-0067)
A high or critical advisory in a dependency fails CI until fixed. A zizmor finding is fixed, or
ignored in `.github/zizmor.yml` with its reason. A new dependency's license must be on the allow
list in `ci.yml`. (ADR-0068)
