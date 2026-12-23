---
status: "proposed"
kind: "requirement-driven"
date: 2026-12-23
decision-makers: [maintainer]
---

# ADR-0088: A site's configuration and what the parts share are a package of their own, with no dependencies

**Requirements served:** `NFR-01`.

## Context and Problem Statement

`NFR-01` has a site adopt CMOKit by adding a dependency and configuration, and upgrade by changing a
version. A site's packages are the ones ADR-0002 names, and each says what it is for, so a site owner
reads its dependencies and knows what runs where.

`@cmokit/cli` held two things: the `cmokit` command and its MCP server, and the site's configuration
with everything the other parts must agree on. The configuration is `defineConfig`, `resolve` and the
`Config` and `Resolved` types. What the parts agree on is the paths and cookie names the edge, the
lifecycle and the Astro integration share, the campaign parameters a visit records, and helpers such
as `normalizePath`, `parseTemplate`, `bareUrl`, `variantCookie` and `referralCode`. `@cmokit/astro`,
`@cmokit/edge` and `@cmokit/lifecycle` depended on the command line package at run time to reach
them, across ten source files. The command itself is a Node program that the Workers never run.

The edge's and the lifecycle's own entry points were also all exported, and two of them, `./worker`
on each, are how the starter builds its Workers and what their READMEs document. A third,
`@cmokit/edge/posthog`, had no user outside its package.

## Decision Drivers

* A package a site depends on at run time carries only what it runs: no command line program in a
  Worker's dependencies.
* What the edge, the lifecycle, the Astro integration and the command agree on is defined once.
* What the edge bundles stays small: the shared entry imports no module of its own, so a Worker
  bundles only what it imports.
* A package exports only what its users import, as its contract shows (ADR-0071).
* Each package keeps its own version (ADR-0070).

## Considered Options

* A published package of its own, `@cmokit/config`, with no dependencies, that the command and the
  other packages depend on
* Keep it all in `@cmokit/cli`, and have the other packages depend on it
* Copy what each package needs into it
* Move it into `@cmokit/edge`, which the lifecycle and the Astro integration would depend on

## Decision Outcome

Chosen option: "A published package of its own, `@cmokit/config`, with no dependencies", because it
is the only option in which each package carries only what it uses while what they agree on is still
defined once.

> A site's configuration, and the paths, names, parameters and checks its parts share, are
> `@cmokit/config`, a published package with no dependencies whose main entry imports no module of its
> own. `@cmokit/astro`, `@cmokit/edge`, `@cmokit/lifecycle` and `@cmokit/cli` depend on it, and
> nothing depends on `@cmokit/cli`, which is the `cmokit` command and its MCP server and exports
> nothing. A site's `cmokit.config.ts` imports `defineConfig` from `@cmokit/config`. A package exports
> an entry point only when something outside it imports it: the edge's and the lifecycle's `./worker`
> stay, and `@cmokit/edge/posthog` is not exported.

### Consequences

* Good, because a Worker's dependencies are what it runs, and the `cmokit` command is a development
  dependency of a site and nothing more.
* Good, because each package's contract lists only what its users import.
* Bad, because a site upgrades two packages where it upgraded one, and changes the import in its
  `cmokit.config.ts` from `@cmokit/cli` to `@cmokit/config` once.
* Bad, because a new package is published by hand the first time (ADR-0070), before any version of a
  package that depends on it, or installs of that version fail.
* Neutral, because what the Workers bundle does not change: they bundled only what they imported from
  `@cmokit/cli` already.

### Confirmation

`npm run check:boundaries` fails when the edge imports `@cmokit/cli` or a subpath of `@cmokit/config`,
or when `@cmokit/config`'s main entry imports a module of its own or it depends on any package.
`npm run check:contracts` shows each package's exports, which a code owner reviews (ADR-0071), and
`npm run check:unused` fails on an export nothing imports. The publish workflow skips a package while
a CMOKit package it depends on has no version on npm that its range accepts.

## Pros and Cons of the Options

### A published package of its own, `@cmokit/config`, with no dependencies

* Good, because each package carries only what it uses, and what the parts agree on is defined once.
* Bad, because there is one more package to version, and its first version is published by hand.

### Keep it all in `@cmokit/cli`, and have the other packages depend on it

The status quo, and it costs nothing in bundle size: a Worker bundles only what it imports.

* Good, because nothing moves, and a site imports from one package.
* Bad, because every run time package depends on a command line program, and a site owner reading
  the Workers' dependencies sees a tool that never runs there.
* Bad, because the command's own version moves for configuration changes and the other way round, so
  neither version says what changed for its users.

### Copy what each package needs into it

* Good, because no package depends on another for configuration.
* Bad, because the paths and cookie names the edge, the lifecycle and the Astro integration share
  would be defined three times, and a change to one copy breaks the site silently. This is the
  failure the shared constants exist to prevent.

### Move it into `@cmokit/edge`, which the lifecycle and the Astro integration would depend on

* Good, because it adds no package.
* Bad, because the lifecycle and the Astro integration would depend on the edge Worker to reach a
  configuration type, and the command would too; the same mismatch as today, moved to another
  package.

## More Information

**Follow-on obligations.** The maintainer publishes `@cmokit/config`'s first version by hand, before
approving any staged version of a package that depends on it; the publish workflow skips those
packages until it is on npm. Anything every part must agree on goes in `@cmokit/config`, not in the
package that first needs it. The starter depends on `@cmokit/config` directly, as its
`cmokit.config.ts` imports it.

**Reversal cost.** Low while the packages are 0.x: folding `@cmokit/config` back into another package
is a minor release of each and a changed import in each site's configuration.

ADR-0002 names the published packages, ADR-0011 how they are built, ADR-0070 how they are versioned,
and ADR-0071 how their exports are reviewed.

## Revisit when

A part needs a dependency to read or check the configuration, such as a schema library, which would
end its having none; or a second command line program needs the same configuration.
