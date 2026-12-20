---
status: "proposed"
kind: "substrate"
date: 2026-12-20
decision-makers: [maintainer]
---

# ADR-0076: A pull request's changed logic lines are mutation tested and held to 80%

## Context and Problem Statement

Coverage (ADR-0064) says which lines a test ran, not whether a test checked what they decide. A test
that calls a function and asserts nothing about its answer covers every line it runs. The rule that a
test's expectations are worked out from its inputs has nothing that enforces it. Mutation testing
does: it changes the code one small step at a time (a `<` to `<=`, a condition to `true`, a string to
empty) and runs the tests that cover it. A mutant the tests still pass on survives, and names a line
whose effect no test checks.

A trial with Stryker 10, which runs Node's own test runner through its TAP runner, 4 workers:

| Run | Mutants | Killed | Time |
|---|---|---|---|
| `packages/edge`, whole | 509 | 81.7% | 50 s |
| `packages/issuer`, whole | 1,805 | 73.8% | 19 min 45 s |
| one 324-line file in `packages/content` | 352 | 75.3% | 3 min 36 s |
| the same file, 60 changed lines | 115 | 81.7% | 1 min 7 s |

## Decision Drivers

* Every pull request that changes logic is checked, not only some.
* No pull request waits longer for CI than it does today.
* A change is judged on its own lines, as changed-line coverage is, not on code written before.
* Node's test runner, as for every other test (ADR-0007).

## Considered Options

* A pull request's changed logic lines, held to 80% killed, and every package reported weekly
* Every changed logic file, whole, held to 80%
* Every package, whole, on every pull request
* A weekly report only

## Decision Outcome

Chosen option: **a pull request's changed logic lines, held to 80% killed, and every package reported
weekly.**

> `scripts/mutation.ts` runs Stryker on the lines a pull request adds or edits in the packages' logic
> files (TypeScript under each `packages/*/src/`, neither a declaration nor a generated file), with
> each package's own tests, and fails when they kill under 80% of those mutants, naming each
> survivor's line and change. A timeout counts as killed; a mutant no test runs counts as surviving.
> CI runs it on every pull request as its own job, beside the others, and `All gates` requires it. The
> `mutation` workflow runs it weekly on each package, whole, and reports each package's score and
> survivors in its summary, to burn down; that run fails nothing. `npm run mutation` runs the
> change's lines locally against `origin/main`.

### Consequences

* Good, because a test that runs a changed line without checking it fails the pull request, by name.
* Good, because the job runs beside the recorded flows, which take longer, so CI waits no longer.
* Bad, because a large change mutates more lines and its job takes longer, about a minute per
  hundred mutants on four workers.
* Bad, because Stryker runs each covering test file whole, not each test, so a large test file makes
  every mutant it covers slower.
* Neutral, because the cards' TSX and the scripts are not mutated: the cards are measured in the
  browser flows (ADR-0057), and the scripts are CI's own.

### Confirmation

The `mutants in the changed lines` job in `.github/workflows/ci.yml` runs `node scripts/mutation.ts`
with `PR_BASE` on every pull request, and `.github/workflows/mutation.yml` runs each package weekly.
`scripts/test/mutation.test.ts` checks which lines are mutated, how mutants are counted, and a real
Stryker run on a small package.

## Pros and Cons of the Options

### A pull request's changed logic lines, held to 80%, and every package weekly

* Good, because a typical change runs in about a minute.
* Good, because old code neither blocks a change nor goes unmeasured: the weekly run lists it.
* Bad, because a survivor in unchanged code waits for someone to read the weekly report.

### Every changed logic file, whole, held to 80%

* Good, because every file a change touches ends at 80%.
* Bad, because one changed line in a long file mutates all of it, minutes per file.
* Bad, because files written before the gate score under 80%, so a one-line fix fails for old code.

### Every package, whole, on every pull request

* Good, because the whole product is held every time.
* Bad, because one package takes 20 minutes, and the largest is six times its size.

### A weekly report only

* Good, because it costs no pull request any time.
* Bad, because nothing stops a change whose tests check nothing.

## Revisit when

* Stryker can run each of Node's tests on its own, not each test file.
* The weekly run shows a package's whole score at 80%, so its files can be held whole.
