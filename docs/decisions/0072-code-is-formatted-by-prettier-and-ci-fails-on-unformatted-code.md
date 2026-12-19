---
status: "proposed"
kind: "substrate"
date: 2026-12-19
decision-makers: [maintainer]
---

# ADR-0072: Code is formatted by Prettier, and CI fails on unformatted code

## Context and Problem Statement

CMOKit had no formatter and no `.editorconfig`, so its layout was whatever each session wrote. A
diff mixed layout with change, long lines ran past 150 characters, and two sessions could reformat
the same lines back and forth. Every change here is written by a model and read by one maintainer,
so any noise in a diff costs the scarcest attention the project has.

## Decision Drivers

* A diff shows what changed, never how it was laid out.
* No layout decision is left to a session or a reviewer.
* A tool the editor, the sessions and CI all run the same way.
* No change to what the code does or ships.

## Considered Options

* Prettier, with an `.editorconfig`
* Oxfmt
* No formatter, with layout rules in `CLAUDE.md`

## Decision Outcome

Chosen option: **Prettier, with an `.editorconfig`.**

> Prettier formats every TypeScript, TSX, JavaScript and CSS file, 100 characters wide, with single
> quotes in code and double quotes in CSS. It leaves text inside template strings alone, so nothing
> the code sends or shows changes. Files a script writes (`docs/contracts/`, the issuer's schema) are
> left to their scripts. `.editorconfig` sets whitespace for every editor. `npm run format` formats;
> `npm run check:format`, part of `npm run check`, fails on any file Prettier would change.

### Consequences

* Good, because a diff holds only the change, and layout is never discussed.
* Good, because CFOKit's web client uses Prettier at the same width.
* Bad, because the first reformat touches nearly every file, so `git blame` needs it listed in
  `.git-blame-ignore-revs` to look past it.
* Neutral, because Markdown is left alone: the records and docs are hand-wrapped prose, and tables a
  check reads would be realigned.

### Confirmation

`npm run check:format` runs in CI's check job, as part of `npm run check`.

## Pros and Cons of the Options

### Prettier, with an `.editorconfig`

* Good, because it is the formatter most editors and tools already support.
* Bad, because it is slower than a native formatter, which matters little at this repository's size.

### Oxfmt

* Good, because it is Prettier-compatible and much faster.
* Bad, because it is still before its 1.0 release (0.83 on Dec 19, 2026), so its output can still
  change between versions.

### No formatter, with layout rules in `CLAUDE.md`

* Good, because it adds no tool.
* Bad, because rules a person or a model applies by hand drift, and nothing checks them.

## Revisit when

* Oxfmt reaches 1.0, and switching would make the check meaningfully faster.
* oxlint (the linting step) offers formatting of its own that matches.
