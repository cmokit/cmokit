---
status: "proposed"
kind: "requirement-driven"
date: 2026-11-13
decision-makers: [maintainer]
---

# ADR-0049: The cards Claude shows are MCP Apps, written in React and built into one page each

**Requirements served:** `LEAD-04`, `HST-17`, `CNT-34`.

## Context and Problem Statement

The content server's tools answer in text (ADR-0029). For the waitlist (`LEAD-04`, ADR-0043) that is
the wrong surface: a brand's user scans a ranked list, sorts and filters it, and activates or
declines people one at a time, today only on the account page (`HST-17`, ADR-0041). Most of that
work is ongoing, while the rest of the account page is one-time setup, and the person already works
in Claude.

The MCP Apps extension lets a tool name a `ui://` resource that the host renders beside the tool's
result, in a sandboxed frame that talks to the host by postMessage. Claude supports it on the web,
on the desktop and on iOS and Android, and ChatGPT implements the same standard. A card is one HTML
page the server serves, so whatever writes it needs a build step that ADR-0007's TypeScript, run by
stripping types, does not have. The question is what the cards are written in and how they reach the
server.

## Decision Drivers

* A card works in every host that implements MCP Apps, from one page the server serves.
* The cards and the account page can share one way of building interfaces as both grow.
* The protocol's own helpers, accessible components and a theme from CMOKit's own look (ADR-0046).
* Claude, which writes nearly all of CMOKit's code, writes the framework reliably.
* The content server's handlers stay web-standard and tested on Node (ADR-0003, ADR-0007).

## Considered Options

* React, built by Vite into one self-contained page per card, handed to the server by its adapter
* Svelte, built the same way
* Solid, built the same way
* Plain HTML and script, written by hand like the account page

## Decision Outcome

Chosen option: "React, built by Vite into one self-contained page per card, handed to the server by
its adapter", because it is the only framework with the MCP Apps SDK's own helpers and OpenAI's UI
kit, with the official shadcn components, and with the strongest evidence that Claude writes it
reliably. Svelte and Solid are smaller and faster, but in a card the SDK itself outweighs the
difference, and the host can load a card before the tool is called.

> Each card's source is `packages/content/apps/<card>/`, in React and TSX, styled with Tailwind
> from CMOKit's own look in `apps/theme.css`, with shadcn's components in `apps/ui/`. It talks to the
> host through `@modelcontextprotocol/ext-apps`. The content package's build runs Vite after `tsc`
> and writes each card to `dist/apps/<card>.html`, one page with its script and styles inlined. The
> card's TSX is the one place in the repository that Node does not run by stripping types; logic a
> test needs lives beside it in plain `.ts`. The content server takes the built pages as `apps`, as
> it takes the fonts; hosted CMOKit's adapter bundles them as text. With a page, a tool that has a
> card names it in `_meta.ui.resourceUri`, the server lists it under `resources/list` and serves it
> at `resources/read` as `text/html;profile=mcp-app`, with the look's two fonts loaded from the
> server's own origin, the only source its policy names. Without one, the tools answer in text alone.
> A card changes records only by calling the server's own tools, which answer with what changed.
> A tool only its card calls, such as Done on the make card's steps (`piece_step`), is marked for the app alone
> (`_meta.ui.visibility: ["app"]`) and is listed only where the server has the cards. A card opens a
> page outside Claude only by the host's `ui/open-link`, which Claude confirms with the person.
> A burst of taps on one link, such as a phone's ghost click, asks the host once (`ui/open.ts`), so
> the person sees one Open link dialog.
> The setup card changes nothing itself: Connect and Disconnect each open that connection's page on
> the account page (ADR-0019), where the person connects or disconnects it.
> A card opens the next step's own card in its own frame, by a tap on the tool that shows that card
> (`OPENS` in `packages/content/src/index.ts`): Approve on the brief card, once nothing is left waiting
> for approval, turns the card to the next step, Record the voiceover where a spoken line changed or
> else Make the video, which opens the make card by `piece_make`; the make card, while changes to the
> brief wait, pauses and opens the brief card by `piece_show`; and the status card's Open brief, Make it, Open boost and Open plan open the brief,
> make, boost and plan cards by `piece_show`, `piece_make`, `boost_results` and `experiment_show`. The make card's Propose a boost, on a posted piece, opens a form for the budget, the end, the audience, a special ad category and, when the ad account has none, a spend limit, filled from what `boost_options` reads can be proposed; its Propose opens the boost card by `boost_propose`, where only Approve spends. When something comes first, such as the brand's audience or the Meta setup, the make card says what to ask Claude in the chat instead. The status card's Boost line opens the make card, where the form is. The
> answer to such a tap carries the opened card's own tap address, so its buttons work in place; a
> refused one keeps the tapping card's, as that card stays. The status card's Look opens the boost card
> the same way, and its Check again reads the status again by `work_status`, which reads Meta's setup
> again. No card sends Claude a message: some hosts refuse a card's `ui/message` with no word to the
> person, and a button that may do nothing is worse than none. A step that needs Claude to think, such
> as writing a brief, reworking one or reading an experiment's results, has no button:
> the card says "Ask Claude in the chat to …", and the step's own card then asks for whatever it posts,
> spends or approves.
> A decision is recorded only by the person's tap on a card, through a tool only that card calls
> (`CNT-34`): Approve on the boost card runs a boost (`boost_approve`), Approve on the brief card
> approves a piece's brief as the card showed it (`piece_approve`, refused if the brief was saved again
> since; once a brief has been approved, only the changes since are asked about, by Approve, which names how many, or one
> at a time, against the brief, beats and hand-off values kept with each approval), Approve on the brand card saves a proposed brand context change (`brand_approve`,
> ADR-0023), Start on an experiment's plan card starts the experiment it showed
> (`experiments_start`, ADR-0056), and Approve the week on the week's plan card, which shows each
> drafted piece's brief, starts the experiments and approves the briefs it showed, together
> (`plan_approve`); each is refused if what the card showed changed since. The model's own tools
> draft and propose; none of them records an approval. Change on the brief card edits a beat's
> on-screen text, its spoken line or the caption in place (`piece_edit`, refused if the brief was saved
> again since the card showed it), and the edit waits for the person's Approve like any change to a
> brief. A change that needs Claude's thinking, to a brief, a brand context proposal or a plan, is asked
> of Claude in the chat, as each card says, and Claude saves a new draft or proposal, which the card
> shows again.
> A tap reaches CMOKit itself, not by asking the host to call the tool: some hosts answer a card's
> `tools/call` without making it. Each answer a card shows carries, in `_meta["cmokit/tap"]`, which a
> host hands the card and not the model, an address on CMOKit's own origin, `/tap/<token>`, where the
> token is sealed with a key derived from the deployment's credential key and names the brand, the
> person and the card, for an hour, and works once: each answer to a tap carries the card's next
> address (ADR-0089). The card posts the tool's name and arguments there, and CMOKit
> runs it exactly as an MCP call from that person (the same sign-in, terms and lapse checks), but only a
> tool that card calls or one that shows a card it opens. Each card's content security policy lets it connect to that origin alone. The
> card asks the host instead only when it has no such address or cannot reach it, and an answer with no
> record in it is never taken for a save.
> A card shows what it shows as it stands now, never as it stood when the host first handed it the
> answer: a host may draw a card again from that answer, as Claude's iPhone app does when the person
> scrolls back to it, and a brief approved since would still ask to be approved. So each answer a card
> shows carries, in `_meta["cmokit/fresh"]`, the read of the same thing now (`packages/content/src/fresh.ts`):
> `piece_show` for the brief card, `piece_make` for the make card, `plan_show` for the week the plan card
> showed or `experiment_show` for its experiment, `boost_show` or `boost_results` for the boost card,
> `brand_proposal_show` for the brand card, `messages_inbox` for the messages card, which keeps the
> drafts as they are, and `work_status`, `waitlist_list` and `account_status` for the status, waitlist
> and setup cards. Each is a read, and the card's own, so its tap reaches it. The card makes that read
> by its tap before it shows anything it can act on. A tap address works once and lasts an hour, so a card drawn
> again from the answer it was handed is answered `401`, and makes the read through Claude, whose answer carries a new address.
> A card never shows the answer it was handed in place of a read that fails: it says it could not reach
> CMOKit. `boost_show`, `brand_proposal_show` and `messages_inbox` are card-only reads.
> A card follows Claude's design guidelines for MCP Apps: inline it fits its content with no scrolling
> of its own, at most a handful of items, at most two buttons and visible controls in place of menus,
> and a list longer than that opens full screen from the card's own button, by `requestDisplayMode`,
> or in place under the handful from a Show more, as the status card's does. A host that offers no full
> screen, or refuses it, shows the full view in place. Backgrounds, text,
> borders and the body font are the host's style variables, with CMOKit's look as the accent, the
> heading font and the fallback where a host sends none.

### Consequences

* Good, because the waitlist is worked on where the person already is, on a phone too.
* Good, because the protocol's helpers and shadcn's components are used as they are published.
* Good, because a self-hosted deployment that passes no pages gets the same tools in text, except
  the approvals.
* Bad, because a deployment that passes no pages cannot approve a brief, save a brand context
  change or start an experiment, since only a card records a decision; the built pages ship in the package for that reason.
* Bad, because a card is about 520 KB, 144 KB gzipped, most of it the SDK and its schema library.
* Bad, because the repository now has a build step for source Node cannot run, and React and Vite
  to keep current.

### Confirmation

`e2e/render.spec.ts`: a double tap on Save video asks the host to open the video once.
`packages/content/test/server.test.ts`: with the cards built, the waitlist tools and account_status
name theirs, the server lists and serves them with the fonts from its own origin, the card-only tool
is marked for the app, and without the cards nothing changes and the card-only tool is not there.
`packages/content/test/waitlist-card.test.ts`: the card's filters, sorts and search, and its theme
matching the look's tokens in light and dark. `packages/content/test/setup-card.test.ts`: the setup
card's rows and the fresh link Connect opens. `packages/content/test/make.test.ts`: the make card's
steps, its progress and Done. `packages/content/test/brief-card.test.ts`: the brief card's fields,
its state and the message Change sends. `packages/content/test/brand-card.test.ts`: the
brand card's word-by-word changes, offers and targeting. `packages/content/test/plan-card.test.ts`:
the plan card's week, experiments, design lines, briefs, what Approve the week approves and what it
and Start send. `packages/content/test/fresh.test.ts`: every card that acts carries a read that only reads and that
its own tap may make, of the same thing it showed, and a brief card drawn again from its first answer
after Approve shows the brief approved with nothing waiting. `packages/content/test/taps.test.ts`: the tap address is in the answer's `_meta` and
nowhere the model reads, a tap approves a brief as that person, and a tap is refused for a tool another
card calls, a forged or lapsed address, or someone who is not a user; a refused tap still carries the
address, and a tap on a brief never approved approves it whole; the brief card opens the make card, and the paused make card the brief card, by
a tap, whose answer carries the make card's address, and the status card opens the brief card. `e2e/brief.spec.ts`: Approve saves
in a host that answers the card's calls without making them, and Change saves an edit that waits as a
change until it is approved, after a warning that it sends the brief back for approval. `brief-changes.test.ts`: an edit on the card waits for Approve, an edit back to
the approved words keeps the approval, and a stale or posted brief refuses it. `server.test.ts` also asserts that `piece_approve`, `piece_edit`, `boost_options`, `brand_approve`, `experiments_start`
and `plan_approve` are marked for the app alone. `packages/content/test/status.test.ts`: the status card's sections,
what each piece, boost and experiment has done and left, the card, message or page each button opens or starts,
and the thing to do next. `npm run check:hosted` bundles the cards into the
hosted Worker. The recorded flows in `e2e/` (ADR-0057) draw each card in a browser, in a host that
speaks the MCP Apps protocol through the SDK's own host side, and tap through it against the content
server: a card that fails to draw or to do what its buttons say fails the `record` workflow.

## Pros and Cons of the Options

### React, built by Vite into one self-contained page per card, handed to the server by its adapter

* Good, because it meets every driver.
* Bad, because its runtime is the largest of the three, and the slowest in js-framework-benchmark.

### Svelte, built the same way

* Good, because its card is about a fifth of React's before the SDK, and it is faster.
* Bad, because the SDK has no Svelte helpers, shadcn-svelte is a community port, and the published
  evidence on how well Claude writes it is weaker.

### Solid, built the same way

* Good, because it is the smallest and fastest of the three.
* Bad, because version 2.0 is still in release candidates, its component library is before 1.0, and
  its shadcn ports are split, which the second and third drivers rule out.

### Plain HTML and script, written by hand like the account page

* Good, because nothing is added to build or keep current.
* Bad, because a list that sorts, filters, expands and calls tools is a small application, and
  writing each one by hand leaves the cards and the account page nothing to share.

## More Information

**Follow-on obligations.** The account page moves to React as well, with React Router on Workers,
in its own pull request and record. The dismissable notice and the copy block are shared from
`apps/ui/`.

**What a tap that fails says.** A card shows what came of a tap beside the button tapped, never only at
the card's top, which on a long card is off screen while the person is at the button. A tap on Approve
that saves nothing also tells Claude, in the person's chat, what the card said and which host it runs
in, so the chat knows it did not go through and why without the person reading it off the card. Claude
on iPhone refuses a card's message, so there the card's own words are all the person sees. Every
answer to a card's call carries the card's tap address, a refusal too, so a tap after a refused one
still reaches CMOKit itself. A brief never approved has no changes to approve one at a time: the card
names changes only while some wait, and any Approve on such a brief approves it whole.

**The card trace.** Each brand keeps a trace of its cards, hop by hop, so a tap that stops can be
followed to where it stopped rather than guessed at. CMOKit records each card page a host fetches,
with a short id of the build it served; each tool call, made by the host or by a tap, with the card it
came from, whether it saved and whether its answer carried the card's tap address; and each tap it
refuses, with why. Each card page is served with that build id and an address, `/trace/<token>`, sealed
like a tap's for the brand and person whose host fetched it but for the trace alone, so it never works
as a tap's address, nor a tap's as a trace's, where the card reports that it loaded,
the host it runs in and whether that host offers to make tool calls for cards, which button was tapped, each answer it got and
whether that carried its tap address, each tap and the way it went, each message it sent Claude, and
what came of each. A report goes by fetch, and by an image's address when the fetch fails, so a card
whose connections are blocked still shows up, with why. A report sealed for a card that has lapsed is
still taken, marked so, since a host may keep a card from an earlier fetch; the address lets a card add
to its brand's trace and nothing else. The trace keeps no one's name or email, only the latest 300
rows, and each row is also written to the Worker's logs. `card_trace` reads it.
`packages/content/test/trace.test.ts` follows a tap through every hop.

**Reversal cost.** Moderate: a card is one page behind one address, so replacing a framework
replaces the cards' source and nothing in the server.

## Revisit when

* The SDK's own weight shrinks, so a smaller framework would make a card markedly lighter.
* A host stops supporting MCP Apps, or supports them differently.
* Many cards show in one conversation, and their size becomes what people notice.
