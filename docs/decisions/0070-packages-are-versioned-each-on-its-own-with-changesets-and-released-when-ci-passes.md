---
status: "proposed"
kind: "requirement-driven"
date: 2026-12-19
decision-makers: [maintainer]
---

# ADR-0070: Packages are versioned each on its own with Changesets, and released when CI passes

**Requirements served:** `NFR-01`.

## Context and Problem Statement

`NFR-01` has a site adopt CMOKit by adding a dependency and configuration, and upgrade by changing a
version. So a version has to mean something: a site owner reads what changed between two versions and
knows whether an upgrade can break them.

Five packages are published to npm: `@cmokit/cli`, `@cmokit/edge`, `@cmokit/astro`,
`@cmokit/lifecycle` and `create-cmokit`. Each has its own version, and they move at different rates.
Versions were bumped and release notes written by hand, under one repository tag for packages on
different versions. Two more packages, `@cmokit/content` and `@cmokit/issuer`, run only as hosted
CMOKit and were never published, but nothing marked them so. Hosted CMOKit deploys each merge by its
commit (ADR-0066), so it needs no version of its own.

## Decision Drivers

* A site owner sees what changed in each package, and whether it breaks them, before upgrading.
* A contributor says what a change means for a release when they make it, not the maintainer later.
* Each package keeps its own version.
* Publishing stays staged for the maintainer's approval under two-factor authentication (ADR-0011).
* No step depends on a person remembering it.

## Considered Options

* Changesets, with a release pull request and a publish run once CI passes on it
* Versions and notes by hand, as before
* Versions from commit messages (semantic-release)
* One version for every package, moved together

## Decision Outcome

Chosen option: **Changesets, with a release pull request and a publish run once CI passes on it.**

> A pull request that changes what a published package ships adds a changeset: which packages, a
> patch, minor or major bump for each, and one line for the release notes. One that needs no release
> adds an empty changeset. The packages are 0.x, so a breaking change is a minor. `npm run release`
> turns the changesets into new versions and changelogs, in a release pull request that changes
> nothing else. When it merges and CI passes on that commit, `publish.yml` stages each new version on
> npm, then tags it as `<package>@<version>` and creates its GitHub release from its changelog.
> `@cmokit/content` and `@cmokit/issuer` are private and never released.

### Consequences

* Good, because each package's changelog says what changed in it, in the words of the person who
  changed it.
* Good, because a release is a pull request like any other, reviewed and checked before it publishes.
* Good, because a tag names exactly one package's version.
* Bad, because every pull request that touches a published package's source carries one more file.
* Neutral, because the versions published before this record have the old repository tags, not tags
  of their own.

### Confirmation

On a pull request, `npm run check:releases` fails when a published package's shipped files change with
no changeset naming it, when a package's published types lose a declaration and its changeset is not
minor or major (ADR-0071), or when a version moves outside a release pull request. `npm run
check:packages` fails when a package would publish a missing file, an export that points nowhere, or
types that do not resolve.

## Pros and Cons of the Options

### Changesets, with a release pull request and a publish run once CI passes on it

* Good, because it is the established tool for independently versioned npm workspaces.
* Good, because the bump and the note come with the change, when its author knows what it means.
* Bad, because a pull request opened by a workflow does not start CI, so the release pull request is
  written by a person or a session, not by a bot.

### Versions and notes by hand, as before

* Good, because it needs no tool.
* Bad, because the notes are written long after the changes, by someone who did not make them all.
* Bad, because nothing catches a package released without its change, or a version moved by mistake.

### Versions from commit messages (semantic-release)

* Good, because a version follows from the commits with no extra file.
* Bad, because the history is squashed from pull request titles, which are written for reviewers, not
  for a site owner reading a changelog.
* Bad, because a wrong word in a title becomes a wrong version, with nothing to review first.

### One version for every package, moved together

* Good, because a site owner tracks one number.
* Bad, because a change to one package releases all five, and a site owner cannot tell which changed.

## More Information

A changeset's file lives in `.changeset/`, and `npx changeset` writes one. The release flow replaces
the trigger on a published GitHub release: the release is now created by the publish run itself.

## Revisit when

* A pull request opened by a workflow can start CI, so a bot could keep the release pull request open.
* The packages reach 1.0, and a breaking change becomes a major.
* A package is published for the first time, which a maintainer does by hand before trusted
  publishing can stage it.
