---
status: "proposed"
kind: "substrate"
date: 2026-12-19
decision-makers: [maintainer]
---

# ADR-0071: Published interfaces are committed, and a change to one is reviewed

## Context and Problem Statement

CMOKit has two kinds of interface that people outside the repository depend on. Claude calls the
content server's MCP tools by name, with arguments that match each tool's input schema, and the cmokit
plugin's skills are written against them. Sites import the published packages' types. A change to
either can break someone, yet in a diff it looks like any other line of code, and nothing stops it
merging unnoticed.

## Decision Drivers

- A change to an interface someone depends on is seen and reviewed as such.
- Wording that only a model or a person reads (a tool's description, a comment) changes freely.
- A breaking change to a package's types carries the version bump that says so (ADR-0070).
- The check runs in CI with the tools CMOKit already has.

## Considered Options

- Generated contract files in `docs/contracts/`, checked against the code and owned by a code owner
- An API report tool, such as API Extractor
- No contract, with review left to read the code

## Decision Outcome

Chosen option: **Generated contract files in `docs/contracts/`, checked against the code and owned by
a code owner.**

> `scripts/contracts.ts` writes `docs/contracts/mcp-tools.json`, each MCP tool's name, input shape and
> hints as the content server lists them, and `docs/contracts/<package>.d.ts`, each published
> package's declarations that its exports map reaches (each entry's declaration file and every file
> those import or re-export), with descriptions, titles and comments left out. CI fails when the committed
> files are not what the script writes, and a changed contract is a diff a code owner reviews.

### Consequences

- Good, because a pull request that changes an interface shows it in one file, which names what
  changed.
- Good, because rewording a tool's description or a comment changes no contract.
- Bad, because a contributor who changes an interface runs `npm run build && npm run contracts` and
  commits the result.
- Neutral, because a package's contract holds every declaration file its exports reach, so an
  internal type that a public one refers to shows up too, and a module no export reaches never does.

### Confirmation

`npm run check:contracts`, in CI's build job, fails when a contract is not current. `CODEOWNERS` puts
`docs/contracts/` behind the maintainer's review. `npm run check:releases` fails when a package's
contract loses a declaration and its changeset is not minor or major.

## Pros and Cons of the Options

### Generated contract files in `docs/contracts/`, checked against the code and owned by a code owner

- Good, because it needs no tool beyond the compiler's own declaration output.
- Good, because CFOKit guards its published interfaces the same way.
- Bad, because a declaration file is a rough contract: a moved line reads as a removed one.

### An API report tool, such as API Extractor

- Good, because it reports the exported surface alone, sorted and normalized.
- Bad, because it is built on the TypeScript compiler's classic JavaScript interface, which TypeScript
  7, the compiler CMOKit builds with (ADR-0007), replaces with a different one it marks unstable.
- Bad, because it does nothing for MCP tools.

### No contract, with review left to read the code

- Good, because it costs nothing.
- Bad, because an interface change is easy to miss in a diff, and a missed one reaches users first.

## Revisit when

- TypeScript 7's JavaScript interface is stable, and an API report tool uses it.
- Contract diffs are mostly moved lines, not changes, so the files cost more review than they save.
