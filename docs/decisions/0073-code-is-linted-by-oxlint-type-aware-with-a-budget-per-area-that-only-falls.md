---
status: "proposed"
kind: "substrate"
date: 2026-12-19
decision-makers: [maintainer]
---

# ADR-0073: Code is linted by oxlint, type-aware, with a budget per area that only falls

## Context and Problem Statement

CMOKit had no linter. Types catch what the compiler can prove, but not a promise nobody awaits, a
type assertion the compiler cannot check, a method passed without its object, or a function that has
grown past what one person can follow. A first type-aware run finds about 2,200 such findings across
the repository, most of them one kind: type assertions.

typescript-eslint, the usual choice, cannot run on TypeScript 7, which CMOKit builds with (ADR-0007):
it needs a compiler interface TypeScript 7 does not offer. Fixing 2,200 findings at once is a large,
risky change to code that works, and some fixes (a non-null assertion removed now) would be undone by
the stricter types the next step turns on.

## Decision Drivers

* A new finding fails CI from the first day.
* What exists today is paid down steadily, never allowed to grow.
* Type-aware rules, on the compiler CMOKit builds with.
* Fast enough to run on every pull request.

## Considered Options

* oxlint, type-aware, with a budget per rule per area that only falls
* oxlint, fixing every finding before turning it on
* typescript-eslint

## Decision Outcome

Chosen option: **oxlint, type-aware, with a budget per rule per area that only falls.**

> oxlint lints every file with its type-aware rules (through `oxlint-tsgolint`), with the TypeScript,
> unicorn, React, accessibility, import and promise plugins. The correctness and suspicious categories
> are errors, as are `any`, non-null assertions outside tests, and limits of 800 lines a file, 120
> lines a function and a complexity of 20 outside tests. `scripts/lint-budget.json` holds, for each
> area and rule, how many findings exist today. `npm run lint`, part of `npm run check`, fails when an
> area has more findings of a rule than its budget, and when it has fewer, until `npm run
> lint:update` lowers the budget to match, so every fix stays fixed. A new area or rule starts at zero.
> A test may call `test()` without awaiting it.

### Consequences

* Good, because no new finding of any rule can merge, from the first day.
* Good, because fixes can come one rule or one area at a time, each locked in as it lands.
* Good, because it runs in about two seconds.
* Bad, because existing findings stay until someone fixes them; the budget shows how many, but not
  which ones matter most.
* Neutral, because some findings, such as `no-unnecessary-type-assertion`, change once checked index
  access is on (ADR-0007), so those are fixed after that step rather than before.

### Confirmation

`npm run lint` runs in CI's check job, as part of `npm run check`. `scripts/test/lint.test.ts` pins
how the budget is counted, checked and lowered.

## Pros and Cons of the Options

### oxlint, type-aware, with a budget per rule per area that only falls

* Good, because it uses the same mechanism as the coverage floors (ADR-0064), so it reads the same.
* Bad, because a budget is one more file to keep.

### oxlint, fixing every finding before turning it on

* Good, because the code would be clean at once.
* Bad, because 2,200 changes in one pull request cannot be reviewed, and nothing guards the code while
  they are made.

### typescript-eslint

* Good, because it is the most used TypeScript linter.
* Bad, because it does not run on TypeScript 7 (its maintainers' issue 12518).

## Revisit when

* Every budget reaches zero, so the budget file can go and the rules stand alone.
* typescript-eslint runs on TypeScript 7 and offers a rule oxlint lacks that the code needs.
