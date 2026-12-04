---
status: "proposed"
kind: "requirement-driven"
date: 2026-12-01
decision-makers: [Geoff]
---

# ADR-0056: An experiment is a decision record kept by the content server, and judged by the goal of the offer it promotes

**Requirements served:** `CNT-07`, `CNT-19`, `CNT-28`, `CNT-32`, `CNT-33`.

## Context and Problem Statement

The content skill runs each week's pieces as experiments: a hypothesis, a design, a run, an analysis
and a decision to refine, adopt or try a new hypothesis. Without a record of what was tested, why it
was chosen, what else was considered and why that was passed over, the same questions come back
every few weeks (`CNT-33`). Results already shape the plan (`CNT-28`), and every result is a signal
kept with the brand (`CNT-07`), but nothing says which result an experiment is judged by.

That result depends on what is promoted (`CNT-32`). A brand building a waitlist counts joins, which
the waitlist's funnel already counts by `utm_content` (ADR-0050). A brand selling out an event counts
registrations or ticket revenue, which the event platform gives per piece (ADR-0032). A brand selling
through a checkout or booking tool with no adapter counts the conversions and revenue the person
reports. A brand with nothing to sell yet counts follows. One brand can promote several things at
once, each for a different goal. The skill serves every brand, so none of this can be fixed to one
brand's case.

Experiments are few and small: a handful a month per brand, a few pieces each, read once.

## Decision Drivers

* An experiment's question, evidence, rejected options, design and outcome are kept together, and
  can't be quietly changed after the decision (`CNT-33`).
* Earlier records are found before a new experiment is proposed, by what was varied and measured.
* Each experiment is judged by the result its offer is promoted for, not one result for every brand.
* A goal changed later does not rewrite what a closed experiment was judged by.
* No model runs in CMOKit's services; the server keeps state and counts.
* No new store and no new vendor.

## Considered Options

* An experiment record in the brand's own object, its pieces linked to it, judged by the goal saved
  on the offer and copied into the record when it is designed
* Decision records as Markdown files in the person's own folder or repository
* The decision record kept in each piece's brief
* The goal kept only on each experiment, with no goal on the offer

## Decision Outcome

Chosen option: "An experiment record in the brand's own object, its pieces linked to it, judged by the
goal saved on the offer and copied into the record when it is designed", because it keeps the record
beside the pieces and results it is about, on every surface the person uses, and lets one brand
promote many things each by its own measure.

> **The goal.** Each offer may carry a goal: the result its pieces are judged by, one of `joins`,
> `registrations`, `ticket_revenue`, `conversions`, `revenue` or `follows`, with a target and a date
> when the person has one. It is part of the brand context, so it is saved only through an approved
> `brand_change` (ADR-0023) and read with `brand_read`. The skill proposes it from the offer's pattern
> and destination; the person confirms it.
>
> **The record.** `experiment_save` writes one step at a time: proposed (hypothesis, the evidence and
> why this one now, options passed over with their reasons, the offer, the record it supersedes),
> designed (the one variable, what is held the same, the primary metric, prediction, vehicle, read
> date, what the test can detect, win bar, tiebreakers, and whether the read is directional or a
> finding), started, analyzed (the result against the prediction, labelled finding, lean or too
> early), concluded (refine, adopt or new hypothesis, and why) or abandoned (and why). Designing copies
> the offer's goal into the record and is refused while the offer has none; a test with nothing to
> sell names no offer. The design is fixed once it starts. A concluded or abandoned record is never
> changed; a refinement is a new record that supersedes it. Records are numbered from `EXP-001`
> for each brand, and every step keeps who saved it and when.
>
> **Pieces and results.** A piece is planned for an experiment by its id, or linked to it later, posted
> or not, while the experiment is open and not yet analyzed, so a piece planned before its record was
> saved still counts. `experiments_list` gives a
> brand's records by status, offer, or words in the variable or metric, each with its pieces and
> whether its read date has come. `results_read` lists the running experiments whose read date has
> come, each with its goal's result per piece, counted where it is kept: joins from the waitlist by
> `utm_content`, registrations and ticket revenue from the event platform, the rest as reported.
> Reported numbers add non-follower reach; a post can be marked as a trial reel; and sends per reach
> is computed from the shares and reach reported.

### Consequences

* Good, because an old question can be checked in one call before it is tested again.
* Good, because the same skill text judges a waitlist, an event and a shop each by its own result.
* Good, because a closed record reads as what was decided at the time, whatever changed since.
* Good, because the records go with the brand's export and are erased with it (ADR-0030).
* Bad, because an offer must have a goal before its first experiment, which is one more question at setup.
* Bad, because the record's text fields are written by the model; the server checks they are present,
  not that they are good. The skill's evals judge that.

### Confirmation

Server tests assert that a goal is checked when saved and copied when an experiment is designed; that
an experiment for an offer with no goal is not designed; that a design is fixed once it starts and a
closed record refuses every change; that experiments list by status, offer, variable and metric with
their pieces; that a piece links to an experiment after it is planned until the experiment is analyzed; and that an experiment comes due on its read date with its goal's result per piece,
counted from the waitlist or from what was reported.

## Pros and Cons of the Options

### An experiment record in the brand's own object, its pieces linked to it, judged by the goal saved on the offer and copied into the record when it is designed

* Good, because it meets every driver with the store the brand already has.
* Bad, because a goal outside the six results needs a new value in the server.

### Decision records as Markdown files in the person's own folder or repository

* Good, because the person reads and edits them anywhere, as with the repository's own ADRs.
* Bad, because a hosted creator has no repository, Claude's other surfaces can't reach a local folder,
  and nothing stops a closed record being rewritten.

### The decision record kept in each piece's brief

* Good, because it needs no new record.
* Bad, because an experiment often spans two pieces or none yet, the brief is rewritten on every edit,
  and earlier decisions can't be searched by what was varied.

### The goal kept only on each experiment, with no goal on the offer

* Good, because nothing in the brand context changes.
* Bad, because the person would be asked what an offer is for at every experiment, and two
  experiments on one offer could be judged by different results by mistake.

## More Information

**Reversal cost.** Low: the records are rows in the brand's object, exported with it; the goal is an
optional field on an offer.

## Revisit when

* A brand needs a goal none of the six results describes, such as replies or booked calls counted by
  a connected tool.
* People skip the decision record because a step asks too much, which shows as records left at
  proposed.
* A destination gains an adapter, so a reported result can be counted by the server instead.
