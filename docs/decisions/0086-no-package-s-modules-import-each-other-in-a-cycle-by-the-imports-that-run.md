---
status: "proposed"
kind: "substrate"
date: 2026-12-23
decision-makers: [maintainer]
---

# ADR-0086: No package's modules import each other in a cycle, by the imports that run

## Context and Problem Statement

The content server's `index.ts` and `account.ts` imported each other: the account page needed the
terms check and the shapes of the pages' calls, and the server needed the account page. A change to
either could change the other, and which module finished loading first depended on which was imported
first. Nothing caught a cycle, so another could be added unnoticed.

## Decision Drivers

* A change to a module ripples one way, from what it imports to what imports it.
* Module loading never depends on import order.
* Caught by the check that already guards the packages' boundaries, on every pull request.
* A type imported in both directions costs nothing at run time, so it is allowed.

## Considered Options

* The boundary check fails on a cycle among a package's `src` modules, by the imports that run
* oxlint's `import/no-cycle` rule
* dependency-cruiser, with its `no-circular` rule

## Decision Outcome

Chosen option: **the boundary check fails on a cycle among a package's `src` modules, by the imports
that run.**

> `scripts/check-boundaries.ts` parses each module under each package's `src`, and each card module
> under `packages/content/apps/` once esbuild has compiled away its JSX and types as the cards' build
> does, and follows every static import, side-effect import, re-export and `import()` of another
> module of the same folder, leaving out `import type`, which TypeScript erases. A cycle fails the check and is named by the
> modules in it. What two modules both need goes in a module of its own that both import, as
> `access.ts` holds what the content server and its account page share.

### Consequences

* Good, because a new cycle fails the pull request that adds it, named module by module.
* Good, because it adds no dependency and runs where the other boundaries are checked.
* Good, because the cards are covered too: their two cycles were broken by a module both import,
  `ui/opened.tsx`, through which the brief and make cards open each other in place (#307).

### Confirmation

`scripts/test/check-boundaries.test.ts` shows a two-module cycle, one through a subfolder, a
re-export and `import()`, and a cycle between two cards fail, and a type-only import pass;
`npm run check:boundaries` runs in CI.

## Pros and Cons of the Options

### The boundary check fails on a cycle among a package's `src` modules, by the imports that run

* Good, because it reads imports with the same parser as the other boundary rules.
* Bad, because it is code of CMOKit's own to keep.

### oxlint's `import/no-cycle` rule

* Good, because it is the linter CMOKit already runs, and it covers the cards too.
* Bad, because its two findings in the cards would start the rule with a budget above zero, which
  lets cycles stay.

### dependency-cruiser, with its `no-circular` rule

* Good, because it is a widely used tool for exactly this.
* Bad, because it is one more dependency and configuration for one rule.

## Revisit when

* oxlint's rule at a budget of zero could replace this one, now that the cards have no cycles (#307).
