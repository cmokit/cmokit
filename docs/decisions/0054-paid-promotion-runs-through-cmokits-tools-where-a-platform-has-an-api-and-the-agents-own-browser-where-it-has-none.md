---
status: "proposed"
kind: "requirement-driven"
date: 2026-11-29
decision-makers: [maintainer]
---

# ADR-0054: Paid promotion is set up and run by the person's agent, through CMOKit's tools where a platform has an API and the agent's own browser where it has none

**Requirements served:** `PAID-01`, `PAID-02`, `PAID-03`, `PAID-04`, `PAID-05`, `PAID-07`, `HST-04`, `HST-09`,
`CNT-03`, `CNT-22`, `CNT-33`.

## Context and Problem Statement

A brand promotes what it has posted with ads that run on the ad platforms, Meta and LinkedIn, in its
own ad accounts there (`PAID-01`), starting from whatever mix of personal and business accounts it
has (`PAID-02`). Everything is done for the person except signing in and entering card details
(`PAID-03`), a setup check finds and fixes what is wrong (`PAID-04`), and nothing is spent without
their approval (`PAID-05`).

Promoting a post needs a chain of accounts the platforms only partly expose to an API. On Meta, only
a professional Instagram account (Creator or Business) reaches the API at all, and an ad needs a
Facebook Page even when it runs only on Instagram. The asset chain is a business portfolio holding a
Page, an Instagram account linked to it, and an ad account assigned to that Instagram account, with
the person given a task on each. Meta's Marketing API creates ad accounts for business admins,
assigns them, sets a spend cap, reads whether a post can be boosted, boosts it and reads results. No
API was found to switch an Instagram account's type, create a business portfolio, create a Page for
a real person, or link an Instagram account to a Page, and none adds a payment method: an ad account's
funding source is read-only.

On LinkedIn, a member's profile and a company Page are separate, an ad account belongs to one Page
for life, and Page roles and ad account roles are separate grants. The Boost API boosts a member's
or a Page's post, finds or creates the ad account, and sends the person to a LinkedIn page of its own
to set up billing. No API creates a Page, and Thought Leader Ads have none.

The person runs CMOKit from their own Claude (`CNT-22`), and the agents they run it in, such as
Claude Duet or Claude with Claude in Chrome, already drive a web browser signed in as the person.
CMOKit's hosted services run no model (`HST-09`), and a credential never passes through a
conversation with a model (`HST-04`).

## Decision Drivers

* The person does only what is theirs: signing in, and typing card details (`PAID-03`).
* Every step is confirmed by what the platform reports, not by what a page appeared to do, so the
  setup check and the person see the true state (`PAID-04`).
* CMOKit holds no one's password, session or card, and runs no model (`HST-04`, `HST-09`).
* Nothing new to build where the agent already can, and nothing CMOKit has to keep running.

## Considered Options

* CMOKit's tools wherever a platform has an API, and the agent's own browser, guided step by step by
  the skill, wherever it has none
* CMOKit's tools only, with the person doing every step that has no API, from the skill's
  instructions
* Browser automation of CMOKit's own, run on its servers, signed in as the person
* The agent's own browser for every step, with no tools of CMOKit's

## Decision Outcome

Chosen option: "CMOKit's tools wherever a platform has an API, and the agent's own browser, guided
step by step by the skill, wherever it has none", because it leaves the person only the two steps
that are theirs, confirms every step by the platform's own API, and builds nothing the agent already
does.

> The ads run on Meta and LinkedIn, in the brand's own ad accounts. CMOKit sets them up and runs the
> campaigns there, and runs no ads of its own. A paid skill, in the content plugin, guides every
> step in the conversation. Each step runs on one of three surfaces. CMOKit's tools do every step a
> platform's API offers: reading the brand's accounts, roles and setup, creating and assigning a
> Meta ad account, setting a spend limit the person names, checking and boosting a post, changing a
> running boost, and reading results. They are one set of tools for every platform, each naming the platform it acts on, with
> each platform's API behind a client of its own, so a platform added later adds a client and no
> new tools. A card shows what the person looks at or decides: the setup, with each piece ready or
> missing; a spend to approve; and results. The agent's own browser does every step with no API,
> such as switching Instagram to a professional account, creating a business portfolio or a Page,
> linking Instagram to the Page, and granting a role in the admin's own session. CMOKit builds no
> browser automation. For each such step the skill's references give the exact page, what to click
> or fill, what the page shows when it is done, and the API read that confirms it, and the skill
> checks that read before it moves on.
>
> Signing in starts from a Connect button on the setup card, which opens that connection's connect
> step on the account page for the brand, through the person's sign-in if they are not signed in
> there yet; its one button sends them to Meta's or LinkedIn's own authorization; the token goes from the
> platform to CMOKit, sealed with the brand's connections. On Meta it is Facebook Login for Business
> with the Meta app's own ads configuration, kept apart from the Instagram connection's (ADR-0045) so
> that connection keeps working while the ads permissions wait for App Review. It asks for a
> system-user token that does not expire and the portfolio's ad accounts, Pages and Instagram
> accounts, and CMOKit keeps the ad accounts it was given, which may be none yet. Meta does not
> support that login on phones, so its connect step, which Home's Meta ads row opens, says to connect from a computer. Card details are typed by the person on the platform's own
> billing page, which the agent opens for them, and the card waits until the API reports a payment
> method. A boost is for engagement on the post, for visits to the piece's destination through its
> tracked link (ADR-0031), or for messages to the brand's Instagram inbox through the ad's Send
> message button, judged by the conversations it starts. The form starts at the goal chosen from the
> offer's goal, and the person can pick another. It aims at one of the brand's audiences, by
> the targeting saved with the brand context (`CNT-03`): countries or a place and the distance around it,
> ages and languages. An ad aimed at the EU says who pays for it and who it benefits, as the platform
> requires. A partnership ad (`PAID-07`) runs a creator's post as the brand's ad by the partnership ad
> code the creator shares, with the brand as sponsor and both names shown, the same way and on the
> same card; for the brand's own post with a creator, the brand shares its own code. Every spend waits for the person's approval on a card showing the goal, the post, budget, dates,
> audience and spend limit (`PAID-05`), and the experiment the boost tests, with its hypothesis,
> primary metric, win bar and read date (ADR-0056), or a label saying it is a plain boost that tests
> nothing. Before any test spend the skill says what the budget the person names can show, and what
> it would take to reach a finding; the person still names the budget. The spend runs by API once
> they approve. A running boost is paused or stopped, or given a lower budget or an earlier end, on the
> person's word, since that only lowers spend; a restart, a higher budget or a later end waits for
> their approval on the same card, showing the most it can then spend.
>
> When the agent has no browser, the card's button opens the same page and the skill gives the same
> steps one at a time for the person to tap, then checks the result by API.

### Consequences

* Good, because the person signs in and types a card, and does nothing else.
* Good, because every step ends in a platform's own answer, which the setup check reads again
  whenever something stops working.
* Good, because CMOKit's tools only call published APIs with the brand's token, and CMOKit holds no
  session, password or card.
* Bad, because the browser guides go stale when Meta or LinkedIn move a setting, so they are checked
  against the live pages when written and re-checked by the skill's monthly refresh (ADR-0037).
* Bad, because a person whose agent has no browser does the no-API steps by hand, guided one at a
  time.
* Neutral, because boosting promotes a post already posted, which only the person's tap posts
  (ADR-0028).

### Confirmation

Tests assert that no tool's input schema accepts a credential or card detail (ADR-0019), that every
tool that spends requires an approval the person gave on its card, and that the setup check reports
each missing piece of a brand's setup with its fix. The skill's evals (ADR-0052) check that it uses
a tool wherever one exists, confirms each browser step by API, and leaves signing in and card details
to the person. Which steps have an API is checked in review against the platforms' references.

## Pros and Cons of the Options

### CMOKit's tools wherever a platform has an API, and the agent's own browser, guided step by step by the skill, wherever it has none

* Good, because the person does only what `PAID-03` leaves them.
* Good, because each tool returns the platform's exact state and error codes, which the setup check
  and its fixes are built on.
* Good, because it uses the browser the agent already drives, signed in as the person.
* Bad, because two surfaces, tools and browser guides, must both be kept current.

### CMOKit's tools only, with the person doing every step that has no API, from the skill's instructions

The simplest to build: tools, cards and written instructions.

* Good, because nothing depends on the agent having a browser.
* Bad, because the steps with no API are most of setup for a creator starting from a personal
  account, so the person does most of the work, which `PAID-03` rules out.

### Browser automation of CMOKit's own, run on its servers, signed in as the person

A hosted browser, such as Cloudflare's Browser Rendering, would do the no-API steps the same way for
every person, whatever agent they use.

* Good, because it works for a person whose agent has no browser.
* Bad, because it needs the person's session at Meta and LinkedIn held by CMOKit, which `HST-04`
  rules out.
* Bad, because deciding what to click on a changed page is model work, which CMOKit's servers do not
  run (`HST-09`).
* Bad, because it duplicates a browser the person's agent already drives.

### The agent's own browser for every step, with no tools of CMOKit's

* Good, because there is nothing for CMOKit to build but the skill.
* Bad, because a page shows less than the API reports: it gives no error codes, no boost eligibility
  and no spend state to check against, so a step's result cannot be confirmed.
* Bad, because spending through a page puts the person's approval and the spend limit outside
  anything CMOKit can check.
* Bad, because pages move more often than APIs, and every step would break with them.

## More Information

**Follow-on obligations.** The paid skill and its references, with a browser guide for each step
that has no API. A setup card, and a boost card that holds a spend to approve and then its results (ADR-0049). A Meta ads
configuration for the Meta app's sign-in, and a LinkedIn connection. A setup check tool.
Meta App Review, Business Verification and Tech Provider approval, and LinkedIn's Standard tier,
before a brand other than CMOKit's own can use it.

**Reversal cost.** Low: moving a step between the browser and a tool changes the skill's references
and adds or removes one tool, and the person's experience stays the same.

Related: ADR-0019 (credentials on a page), ADR-0028 (posting stays with the person), ADR-0037 (the
monthly refresh), ADR-0045 (a brand's Instagram connection).

Sources, read on 2026-11-28: Meta's developer documentation on the Instagram API with Facebook Login
for Business, Marketing API Instagram ads, using posts as ads, partnership ads, the ad account
reference and access levels; LinkedIn's Boost API overview and member post boost, account access
controls and ad account creation on Microsoft Learn.

## Revisit when

* Meta or LinkedIn add an API for a step the browser does now, such as linking Instagram to a Page or
  adding a payment method.
* A platform refuses or blocks the agent's browser on a step it does.
* The agents people run CMOKit in commonly have no browser.
