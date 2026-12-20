---
status: "proposed"
kind: "substrate"
date: 2026-12-17
decision-makers: [maintainer]
---

# ADR-0064: Logic is unit tested in plain functions, and each area's coverage is held to a floor that only rises

## Context and Problem Statement

`npm test` ran every package's tests (ADR-0007), but nothing measured what they covered and nothing
asked a change to bring tests with it. The marketing recorder showed the cost: how each recorded
moment spent its beat's seconds was worked out inline in `e2e/recorder/moments.ts`, a file no unit
test loads, so a wrong timing was found only by recording a Reel and watching it, and fixed by
trying again. Moving that timing into `e2e/recorder/timing.ts`, with tests whose expectations are
worked out from the beat and the card, put it where a test catches a wrong timing before anything is
recorded.

Measured on 2026-12-17 with Node's own coverage, 561 tests: about 94% of the lines in files the
tests load, but 33 source files that run code and that no test loads at all, among them card
helpers, three Workers' entry points, most of the recorder and every check script. Counting those
files' lines as untested, about 75% of lines are covered. Branch coverage, the better sign of
untested decisions, is lowest in the cards (76%).

The question is what standard the code is held to, and what holds it there without a maintainer
having to notice.

## Decision Drivers

* Catch untested logic when it is written, not when a recording or a customer shows it is wrong.
* Tests that prove behavior: expectations worked out from the inputs, not copied from one run.
* No new service, account or secret; it runs the same on a laptop and in CI.
* Simple enough to read in one file, with no setting to tune per change.
* Never block today's work on yesterday's gaps.

## Considered Options

* Logic in plain tested functions, with a floor per area at today's coverage that only rises, and a
  failing check for any source file no test loads
* One global percentage, such as 80% of lines
* A hosted coverage service that comments on each pull request
* Review alone

## Decision Outcome

Chosen option: "Logic in plain tested functions, with a floor per area that only rises, and a failing
check for any source file no test loads", because it stops new gaps at once, never asks for a
backlog to be paid first, and needs nothing beyond Node.

> We will keep anything that calculates in plain functions with unit tests whose expectations are
> worked out from the inputs, and `npm test` will fail when an area's coverage drops below its floor,
> when a new source file is loaded by no test, or when under 90% of a pull request's own lines run in
> a test. Every area aims at 95% of lines, 90% of branches and 90% of functions.

How it works, as `scripts/coverage.ts` builds it:

* **Areas.** Each package's `src` (and `scripts`) is an area, and so are the cards' plain `.ts`, the
  repository's `scripts` and the browser flows' helpers. The hosted Workers' entry points, and the
  fonts they bundle, run only in Cloudflare's runtime, so the Worker tests cover them there
  (ADR-0075). Card components (`.tsx`)
  and the flows themselves (`.spec.ts`) are covered by the recorded flows (ADR-0049, ADR-0057). The
  renderer's server only runs FFmpeg, which CI's runner lacks, so CI tests it against its own image
  (ADR-0060) and it has no floor; the render logic it runs lives in `content`, which does. The files
  only the recorded flows run (the local stack, the stand-in host, the flows' helpers and the account
  page's server entry, listed in `scripts/coverage.ts`) are measured as the flows run them, against a
  floor of their own (ADR-0057). A file of types alone runs nothing and is left out, and so is a Vite
  config, which holds a build's settings and no logic a test could check.
* **Floors.** `scripts/coverage-floor.json` holds each area's floor for lines, branches and functions,
  in whole percents of the code the tests load, set at today's numbers rounded down, less one point:
  the same tests cover a few branches more or fewer from one run to the next, by up to a tenth of a
  point in the issuer, and a floor that a rerun can fail is noise.
* **Untested files.** The same file lists the source files no test loaded on 2026-12-17. Any other
  source file that no test loads fails the run. The list only shrinks.
* **Rising.** When an area passes its floor by three points, or a listed file is now tested, the run
  fails and asks for `npm run test:update`, which raises floors and drops tested files. It never
  lowers a floor and never adds a file; only a hand edit, reviewed, can.
* **Changed lines.** On a pull request, CI sets `PR_BASE`, and the run reads the lines the change adds
  or edits in TypeScript files (`git diff -U0`). Of those in source files the tests load, the ones
  coverage counts, at least 90% must run in a test, or the run fails and names the lines that did
  not. A file on the untested list is held by the list instead. Nothing else is needed: the report
  the floors read already has each line's count.
* **Targets.** Every area aims at 95% of lines, 90% of branches and 90% of functions. A floor below
  its target rises as tests are added; none is lowered to meet it.
* **Running.** `npm test` runs every test with Node's coverage (`--experimental-test-coverage`), writes
  `coverage/lcov.info`, prints each area against its floor, and checks. `npm test -- <files>` runs
  just those files, without coverage.

### Consequences

* Good, because a new file, or a change that drops coverage, fails before review, with a sentence
  that says what to do.
* Good, because the floor records the standard in the repository, where a change to it is reviewed.
* Bad, because a pull request that adds tests must also commit the raised floor.
* Good, because a change is held to 90% of its own lines whatever its area's floor, so a low floor
  is no excuse for an untested change, and a high one no burden on an unrelated change.
* Bad, because a line that runs only through a Worker's entry point, which no unit test loads yet,
  counts against a change until that entry point has a test of its own.
* Bad, because line and branch coverage show that code ran, not that a test checked what it did; the
  rule on expectations covers that, and only review enforces it.
* Neutral, because the 33 files on the list stay untested until someone moves their logic out and
  tests it.

### Confirmation

Enforced by CI: `.github/workflows/ci.yml` runs `npm test` on every pull request, and it fails on
any floor, untested-file or changed-line problem. `scripts/test/coverage.test.ts` pins how each is
worked out. The rule that expectations are worked out from the inputs is
enforced by review. Lowering a floor or adding a file to the list is a reviewed change to
`scripts/coverage-floor.json`.

## Pros and Cons of the Options

### Logic in plain tested functions, a floor per area that only rises, and a check for untested files

* Good, because each area keeps its own level: the issuer at 84% of branches is not excused by the
  astro integration at 100%, nor the cards blocked for being at 76%.
* Good, because it needs Node alone, which every contributor already runs.
* Bad, because floors are whole percents a point under today's, so a drop of up to two points in a
  large area passes.

### One global percentage, such as 80% of lines

The usual default, and one number to remember.

* Good, because it is simple to state.
* Bad, because today's total is about 75%, so it would block every pull request until unrelated gaps
  are filled, or be set low enough that a well-tested package could lose most of its tests unnoticed.

### A hosted coverage service that comments on each pull request

* Good, because it draws coverage per change and keeps history.
* Bad, because it adds an outside service, an account and a token to CI for what one script and a
  JSON file do, and it does not run on a laptop.

### Review alone

* Good, because it costs nothing to set up.
* Bad, because it is how 33 files came to have no tests: a reviewer cannot see what a change did not
  test.

## More Information

**Follow-on obligations.** A pull request that raises coverage commits the raised floor. Moving logic
out of a listed file into a tested one takes that file off the list. A new area (a new package) gets
its floor from `npm run test:update`.

**Reversal cost.** Low. Removing the check means pointing `npm test` back at Node's test runner and
deleting the floor file; the tests stay.

Related: ADR-0007 (TypeScript on Node, and `npm test`); ADR-0049 (card logic in plain `.ts`);
ADR-0057 and ADR-0058 (the recorded flows and the marketing recorder).

## Revisit when

* Node's test coverage leaves experimental status, or changes its report.
* The list of untested files is empty, when the changed-line rule can count those files too.
* A floor blocks a change that is better left untested, often enough to argue for a narrower area.
