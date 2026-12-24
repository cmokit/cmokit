---
status: "proposed"
kind: "requirement-driven"
date: 2026-12-23
decision-makers: [maintainer]
---

# ADR-0090: A paid test's pieces are boosted together, as one Meta A/B test

**Requirements served:** `PAID-05`, `PAID-06`.

## Context and Problem Statement

An experiment whose vehicle is a paid test compares its pieces by the result of its offer's goal per
dollar, read the day after its last boost ends (ADR-0056). Until now each of its pieces was boosted on
its own, as any post is (ADR-0054): one proposal, one approval and one campaign per piece, offered
again each time a piece was posted. So a test's boosts could start on different days, with different
budgets, and reach the same people, and its read compared pieces that were not run alike. Nothing in
the tools, the make card or the skills kept a test's boosts together.

## Decision Drivers

- A test changes one thing, its pieces, and holds the rest the same: budget, dates, audience and goal.
- No one sees two of a test's pieces, so the pieces don't share an audience.
- The person approves a test's whole spend once, on one card, with the most it can spend together.
- A refusal at Meta partway spends nothing.
- No new service, credential or permission: the Meta ads connection already has the portfolio's.

## Considered Options

- Each piece's boost made alike and approved together, run as one Meta A/B test of their campaigns
- Meta's creative test: one campaign whose ads are the pieces, which Meta spends on evenly
- Each piece boosted on its own, with the skill asking for the same budget and dates each time

## Decision Outcome

Chosen option: "Each piece's boost made alike and approved together, run as one Meta A/B test of
their campaigns", because it is how Meta runs its own A/B tests (an ad study of type `SPLIT_TEST`,
whose cells divide the audience so no one is in two), and each piece keeps the campaign, results and
changes a boost already has.

> `boost_propose` refuses one post or piece of an experiment whose vehicle is `paid` and that has more
> than one piece, and says how many of its pieces are posted. Given the experiment alone, once every
> piece is posted on Instagram, it proposes one boost for each, with the same budget, start, end,
> audience and goal, as one test: 2 to 10 pieces, in an ad account that belongs to a business
> portfolio. The boost card shows each piece with its budget, the share of the audience each gets, the
> most they can spend together, and one **Approve and run**.
>
> Approving makes each boost's campaign, ad set and ad paused, then the A/B test in the portfolio, one
> cell for each campaign with an equal whole share of the audience, then starts them. If Meta refuses
> anything before all have started, those that started are paused again and every boost of the test
> fails with Meta's reason, so nothing spends.
>
> One of a test's boosts can be paused or stopped on its own. Its budget and end change only by
> proposing the test again, so the boosts stay alike. Each boost keeps its piece, so the read takes each
> piece's results as before. The make card's post step says a piece is part of a paid test and how
> many of its pieces are posted, in place of Propose a boost, and on the last one offers Propose the
> test. The content and paid skills propose a test's boosts together, and take the next step from
> CMOKit's records, never from memory.

### Consequences

- Good, because a test's pieces run alike, to separate people, and its read compares like with like.
- Good, because the person approves a test's spend once and sees its total.
- Good, because a boost of its own works as before.
- Bad, because a test waits for its last piece to be posted before any of it is boosted.
- Bad, because a test needs the ad account in a business portfolio, which a plain boost doesn't.
- Neutral, because Meta's own A/B test reporting shows the test too, beside CMOKit's read.

### Confirmation

`packages/content/test/boost.test.ts`: one piece of a paid test is refused and the count of its
posted pieces given; the test is refused until every piece is posted; its boosts are proposed alike,
approved by one call, made paused, put in one A/B test with equal shares and then started; a refusal
at Meta leaves them paused and failed; one boost's budget can't change. `packages/content/test/split.test.ts`
works out the pieces posted and the shares. The recorded flow `e2e/boost-test.spec.ts` proposes a
test from the make card and approves it on the boost card.

## Pros and Cons of the Options

### Each piece's boost made alike and approved together, run as one Meta A/B test of their campaigns

- Good, because Meta keeps each person in one cell.
- Good, because each piece keeps a boost of its own, with its results and changes.
- Bad, because it makes one campaign per piece and one more object, the A/B test.

### Meta's creative test: one campaign whose ads are the pieces, which Meta spends on evenly

- Good, because it is one campaign.
- Bad, because Meta makes new ads from the ones it starts from, so the pieces' own posts, with their
  likes and comments, are not what runs.
- Bad, because it needs a bid strategy and budget rules of its own, apart from every other boost.

### Each piece boosted on its own, with the skill asking for the same budget and dates each time

- Good, because nothing in CMOKit changes.
- Bad, because the pieces still reach the same people, and nothing holds the boosts alike.

## Revisit when

- Meta's creative test can run existing posts as they are, or its API changes how A/B tests are made.
- A paid test needs to compare something other than its pieces, such as two audiences.
