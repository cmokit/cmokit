---
status: "proposed"
kind: "substrate"
date: 2026-12-05
decision-makers: [maintainer]
---

# ADR-0057: The cards and account page are recorded in CI from passing browser runs against a local stand-in stack

## Context and Problem Statement

The cards (ADR-0049) and the account page (ADR-0051) are what a creator sees, mostly on a phone. Their
logic is tested on Node, but nothing renders them in a browser, so a card that breaks only when drawn,
or a flow that reads well in a test and badly on a screen, reaches main unseen. A maintainer checks a
screenshot before merging a change to them, and takes those screenshots by hand.

CFOKit answered the same question with a decision record of its own (its number 74, on its tutorial clips): every Playwright run records video, each step the
viewer should see is a `test.step` whose title is its caption, a reporter keeps each step's span from
a passing run only, ffmpeg cuts the run into clips, and main publishes them as a prerelease's assets.
A clip is cut only from a passing run of its use case, so it can't outlive the behavior it shows.

Two things differ here. CMOKit's screens are cards inside a host (Claude), not pages of its own, and
the content server talks to Instagram, Meta and an event platform that CI can't sign in to. And the
recording is wanted before merge, not only after.

## Decision Drivers

* A recording shows what the code does now, so it is cut only from a run that passed its assertions.
* No secret, real account or outside service in CI, and nothing in a recording that names a real
  brand or person, because the recordings are published.
* The card is drawn by the same build and talks the same protocol it does in Claude.
* The recording of a change is there on its pull request, before merge.
* Mobile first: the creator is on a phone.
* The same mechanism as CFOKit, so one person maintains both.

## Considered Options

* Paced Playwright runs against a local stack with stand-ins, cards in a stand-in host, recorded on
  pull requests and published from main
* Record against the deployed product with a test account
* Screenshot tests that compare pixels against stored images
* Record from main only, as CFOKit does

## Decision Outcome

Chosen option: "Paced Playwright runs against a local stack with stand-ins, cards in a stand-in host,
recorded on pull requests and published from main", because it records exactly what the change does,
with nothing outside CI, before the change merges.

> `e2e/stack.ts` runs the open-source content server on Node's SQLite on two local ports, one for the
> content server and one for the account page, with the built cards and account page, CMOKit's own
> fonts, and stand-ins for CMOKit's sign-in, Instagram, Meta and the event platform, plainly labeled
> as stand-ins wherever a page shows. Each flow seeds a demo brand of its own (`e2e/demo.ts`): the
> fictional pottery studio Brightwater Studio. A card is shown in a stand-in host page that calls the
> tool over MCP, hands the card its result through the MCP Apps SDK's own host side
> (`@modelcontextprotocol/ext-apps/app-bridge`), forwards the card's own tool calls to the server, and
> shows the messages, links and full screen the card asks for. The host is labeled "Stand-in host for
> CI, not Claude". Each spec in `e2e/` is one flow, each step a `test.step` whose title is its
> caption, asserting on the records the flow changes and on what the card asked of the host. Every run
> records video; `E2E_PACE` paces it for a person. A reporter keeps the steps of passing runs, and
> `e2e/cut-clips.ts` cuts each into the whole run as MP4 and GIF and each step as MP4, PNG still and
> WebVTT caption, as CFOKit's do. The `record` workflow runs on every pull request that changes code,
> on the phone only, as one of CI's gates (ADR-0065), and attaches the clips as its `recordings` artifact; on main, and by
> hand, it records the phone and the laptop and replaces the assets of the `recordings` prerelease:
> each flow's whole run as MP4 and GIF, and every step's clip, still and caption in `steps.zip`.
>
> The flows also measure what they cover. The `record` workflow builds the cards, the account page and
> the stand-in host unminified with inline source maps (`CMOKIT_COVERAGE=1`), since a minified line's
> coverage maps back to its neighbours' lines, and every flow takes the coverage of
> each page it runs, the card in its sandboxed frame included, through the flows' own `test`
> (`e2e/fixtures.ts`). The flows' own Node processes (the stack, the runner and its workers) write
> their coverage as they exit. `e2e/coverage.ts` maps it all back to each source file and writes it as
> lcov, and `scripts/browser-coverage.ts` holds two areas to `scripts/browser-coverage-floor.json`, as
> `npm test` holds the unit tests to theirs (ADR-0064): the card components (`.tsx`), and the files
> only the flows run. Lines, branches and functions only rise, and the list of components no flow shows
> only shrinks. A pull request fails when it falls below the floor or adds a component no flow shows.
> Each run's report names every measured file's lines no flow ran, the file missing most first. The target is 80% of card components' lines. `npm run flows:coverage` runs the same locally, and with
> `-- --update` raises the floor.

### Consequences

* Good, because a card that breaks in a browser fails the pull request, and the clips of a change are
  on it before merge.
* Good, because a recording can't show behavior the code no longer has: a failed run cuts nothing.
* Good, because nothing in CI holds a credential except the workflow's own token, which only the
  publish job may write with.
* Bad, because a card is shown in a stand-in host, not in Claude, so a difference in how Claude draws
  it is not caught, and the recordings can't stand in for a platform's review screencasts, which must
  show the real product and the real sign-in.
* Bad, because every recorded pull request installs Chromium and ffmpeg and runs the flows paced.
* Good, because what the flows cover of the card components is measured and can't fall, so "the flows
  cover the cards" is a number, not a claim.
* Bad, because the covering build differs from the deployed one by its source maps and minifying, and the
  flows run in Chromium with sandboxed frames kept in their page's process, so the page's coverage
  reaches them.
* Neutral, because the stand-ins answer from fixtures, so the flows show what CMOKit does with an
  answer, not that the outside service gives it.

### Confirmation

The `record` workflow (`.github/workflows/record.yml`), called by CI, runs `npx playwright test` and
fails when a flow fails, which fails All gates. `scripts/test/clips.test.ts` checks each clip's span, name and caption track. `npm run e2e`
runs the flows locally. On a pull request, the same job fails when what the flows cover falls below
its floor or a component no flow shows is added; `scripts/test/browser-coverage.test.ts` checks the
mapping from a page's and a Node process's coverage to its source and the floor's rules.

## Pros and Cons of the Options

### Paced Playwright runs against a local stack with stand-ins, cards in a stand-in host, recorded on pull requests and published from main

* Good, because it is CFOKit's mechanism, already proven, with the stack and the host the only new parts.
* Good, because the stack is the same open-source server the tests run, so it needs no deployment.
* Bad, because the stand-in host must keep up with the MCP Apps protocol; it is the SDK's own host
  side, so it moves with the SDK.

### Record against the deployed product with a test account

Attractive because it shows the real thing, Claude included.

* Good, because nothing is a stand-in.
* Bad, because it needs a Claude account, an Instagram and a Meta account with credentials in GitHub,
  sign-ins through two-factor and bot checks that automated sign-ins are not allowed past, and it
  records what is deployed, not the change under review.

### Screenshot tests that compare pixels against stored images

Attractive because a changed pixel fails the build without anyone watching.

* Good, because it catches a visual change nobody meant.
* Bad, because every intended change to a card means regenerating images by hand, fonts and
  antialiasing differ between machines, and a still shows no flow: what a tap does is the point.

### Record from main only, as CFOKit does

* Good, because it costs CI time only once per merged change.
* Bad, because the maintainer checks the screens before merging, and from main they come too late.

## More Information

**Follow-on obligations.** A card or account page change that a flow shows keeps its spec passing; a
new card gets a spec. The demo brand stays fictional, and so does everything this workflow publishes.
The recorder of marketing clips (ADR-0058) reuses the stack, the stand-in host, with the card shown
alone, and the cutter, in a project of its own, `reel`, that this workflow also plays against the demo
brand; the clips it makes of a real brand are never published here. CFOKit's decision record on its tutorial clips is the source of the clip
mechanism; a change to one is worth carrying to the other.

**Reversal cost.** Low: the workflow, `e2e/` and two dev dependencies. Nothing in the product depends on it.

## Revisit when

Claude can be driven headlessly with a stand-in connector, so a card can be recorded in the real host;
or the recorded pull requests' CI time becomes the slowest part of review.
