---
status: "proposed"
kind: "requirement-driven"
date: 2026-10-30
decision-makers: [maintainer]
---

# ADR-0025: The weekly review learns from each piece's signals and results, steering the next plan and proposing brand context changes, under one rule of evidence

**Requirements served:** `CNT-07`, `CNT-08`, `CNT-09`, `CNT-19`, `CNT-25`, `CNT-28`, `CNT-33`, `CNT-35`, `LOOP-02`.

## Context and Problem Statement

Every edit the person makes to a draft, every rejection with its reason, every approval and every
result is a signal (`CNT-07`). Changes to the brand context are proposed from those signals, each with
the signals behind it, and take effect only when the person approves (`CNT-08`), the same principle
as `LOOP-02`. The person sees every change and can undo any (`CNT-09`). Results are read weekly, per
piece, format and audience, so audiences learn as the voice does (`CNT-19`). Each week's plan is shaped
by the results so far, leaning towards what converted while still trying something new, and acting on
a difference only when enough pieces stand behind it (`CNT-28`). An eval shows the context improving
after a series of edits (`CNT-25`).

A signal is only useful if it is kept beside the draft it is about and the brand context version it
was written from, across conversations, on any surface. CMOKit's hosted services run no model, so
anything that reads signals and proposes a change in words runs in the person's own Claude.

A piece's result has two parts (ADR-0031). Its conversions are recorded by its destination and read
through an adapter, or reported by the person. Its attention, the views, saves and link taps the
platform shows, is reported by the person. The numbers are small: at five pieces a week for two
audiences in four formats, four weeks hold about five pieces per format and ten per audience, and one
piece that spreads widely can outweigh the rest. At four pieces a side, an exact rank test reaches
significance only when every piece on one side beats every piece on the other, so a count of pieces
cannot be the rule of evidence (`references/experiments-and-timing.md` in the content skill).

## Decision Drivers

* Every signal is kept, whichever conversation or surface it arose in (`CNT-07`).
* A proposed change carries its evidence, and nothing changes without approval (`CNT-08`).
* A bad change is one step to undo (`CNT-09`).
* Results change what is made next, not only how it is written (`CNT-28`).
* A difference is acted on only when enough pieces stand behind it, so one piece cannot steer.
* Every test says, before it runs, what it can detect at the brand's numbers, so a cycle is not spent
  on a question the numbers cannot answer.
* The plan keeps trying new things, so the loop does not narrow too early.
* The person is asked for judgment once a week, not after every edit.
* No model runs in CMOKit's services.

## Considered Options

* Signals and results recorded with each piece on CMOKit's server; a weekly review in the person's
  Claude that steers the next plan and proposes brand context changes, both under one rule of evidence
* The same, steering on every result, with no minimum and no share kept for trying new things
* The same, with a statistical test for each comparison
* Brand context changes alone, with the plan made afresh each week
* Signals kept in Claude's memory, with Claude proposing changes when it notices a pattern
* Changes applied automatically when a pattern repeats, with undo

## Decision Outcome

Chosen option: "Signals and results recorded with each piece on CMOKit's server; a weekly review in
the person's Claude that steers the next plan and proposes brand context changes, both under one rule
of evidence", because results then change both what is made and how it is written, and the same small
rule keeps either from chasing one piece.

> **Signals.** When a piece's draft is shown, rejected, edited or posted, the skill records it on the
> piece (ADR-0029), and the person's tap on Approve on the brief card records its approval (`CNT-34`):
> the draft, the brief the person approved, the rejection's reason (one of
> a short list, and free text), the brand context version it was written from, and later its
> results.
>
> **Measure.** Conversions are a piece's main measure. Attention is the early signal, used when there
> are too few conversions to compare.
>
> **Rule of evidence.** Each week's pieces belong to experiments, each with a decision record
> (ADR-0056) whose design fixes, before it runs, the primary metric, the prediction, the read date,
> the win bar and whether the read can be only directional or can be a finding. On the read date, and
> not before, the review compares rates per reach at the same age, never counts, and labels the
> result a **finding** (the design said it could be one and the win bar was met), a **lean** (it
> points one way but the numbers cannot call it) or **too early**. When every side has fewer than 3
> results, the tiebreakers (hook rate, then completion rate, then link taps) choose the direction.
> Comparisons of the last four weeks by format, audience, offer and hook outside an experiment are
> leans at most, given with the number of comparisons made.
>
> **The plan.** Next week's plan, drafted by the weekly review (ADR-0021) with every brief in it,
> leans towards what earlier experiments adopted, and keeps about one piece in five, as trial reels
> where the question allows, for trying something new. It is a draft the person approves, changes or
> declines, like any other. The review reaches the person as one weekly digest (`CNT-35`): last
> week's results, the decision it proposes for each read, next week's plan, and the week's
> questions together.
>
> **The brand context.** Once a month, in the first digest of the month, the review reads the
> month's signals with the current brand context and proposes at most three changes, each a difference to the context with the signals and results that
> support it (from results, only a finding), such as five edits that each shortened a hook, or an audience whose pieces converted at
> twice the other's. The person approves, changes or declines each, approving only by a tap on the
> brand card (ADR-0023); an approved change is saved as a new version with its reason and its evidence (ADR-0023). A change that results later contradict is
> proposed for undoing in a later review, and the person can restore any earlier version at any time.

A weekly review:

```mermaid
sequenceDiagram
  autonumber
  participant W as Scheduled task or person
  participant C as Content skill
  participant S as Content server
  participant L as Luma
  participant P as Site's PostHog

  W->>C: weekly review (ADR-0021)
  C->>S: results_read
  S->>L: guests of recent events (ADR-0032)
  S->>P: first arrivals and conversions per utm_content (ADR-0036)
  S-->>C: counts per piece, nothing personal kept
  C->>C: each experiment due, against its prediction and win bar
  Note over C: finding, lean or too early,<br/>then refine, adopt or a new hypothesis
  C-->>W: next plan, about 1 piece in 5 exploring
  C-->>W: monthly, up to 3 brand context changes, each with evidence
  W->>C: wants a change
  C->>S: brand_change, proposed
  S-->>W: brand card, before and after
  W->>S: Approve on the card (brand_approve)
```

### Consequences

* Good, because results change what is made next as well as how it is written.
* Good, because one piece that spreads widely cannot steer the plan or rewrite the voice alone.
* Good, because the context's history reads as a record of what the person taught it, with evidence.
* Good, because a small creator learns which way to go from leans, while only a finding changes the
  brand context.
* Bad, because at a few pieces a week, most reads are leans or too early, and a finding takes a bold
  change or a larger budget.
* Bad, because a pattern the person shows early in a month is not learned until the month's review.
* Bad, because edits made outside the conversation, such as in an editing app, are signals only if the
  person brings the final words back.

### Confirmation

The eval of `CNT-25` plays a scripted series of edits that share a pattern through recording and the
weekly review, and asserts that a proposed change names the pattern and cites those edits, and that
drafts written after it is approved need fewer edits. A second eval seeds four weeks of results and
asserts that the plan leans towards the format that converted, that about one piece in five tries
something new, and that an experiment read before its date, or with too few results, is not called a
finding. Server
tests assert that no tool changes the brand context without an approval.

## Pros and Cons of the Options

### Signals and results recorded with each piece on CMOKit's server; a weekly review in the person's Claude that steers the next plan and proposes brand context changes, both under one rule of evidence

* Good, because it meets every driver.
* Bad, because a lean is judgment, not statistics, and the win bar's defaults are tuned by use.

### The same, steering on every result, with no minimum and no share kept for trying new things

* Good, because the plan reacts at once.
* Bad, because a single piece that spreads widely would steer every following week, and the plan
  would stop trying anything it has not already tried.

### The same, with a statistical test for each comparison

* Good, because a difference would carry a stated confidence.
* Bad, because at four to ten pieces a side a test rarely finds anything, and its precision would
  look more certain than the numbers are.

### Brand context changes alone, with the plan made afresh each week

* Good, because there is one lever to understand.
* Bad, because the plan, which formats and audiences get the week's pieces, is where results matter
  most, and it would never learn.

### Signals kept in Claude's memory, with Claude proposing changes when it notices a pattern

* Good, because it needs no server.
* Bad, because memory is free text Claude curates itself, so signals are lost or merged, carry no
  link to a piece or a context version, and results never reach it.

### Changes applied automatically when a pattern repeats, with undo

* Good, because the context improves with no effort from the person.
* Bad, because the brand context changes only with the person's approval (`CNT-08`).

## More Information

**Reversal cost.** Low: signals and results are kept either way, and the window, the win bar and the
share for trying new things are the skill's text.

## Revisit when

* People decline most proposed changes or plans, which says the proposals are wrong or too frequent.
* The eval of `CNT-25` shows no fall in edits after approved changes.
* Customers post or spend enough that most experiments can reach a finding, so a statistical test
  could replace the win bar.
* Across a quarter, the pieces kept for trying new things never produce a winner.
