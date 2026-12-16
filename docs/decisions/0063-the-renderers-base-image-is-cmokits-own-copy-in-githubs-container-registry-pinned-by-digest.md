---
status: "proposed"
kind: "substrate"
date: 2026-12-16
decision-makers: [maintainer]
---

# ADR-0063: The renderer's base image is CMOKit's own copy in GitHub's container registry, pinned by digest

## Context and Problem Statement

The renderer's image (ADR-0060) is built from `packages/content/renderer/Dockerfile` twice: by CI, which
renders a Reel in it on every pull request and push to main, and by Wrangler on every deploy of the
content server. Its base was the official `node:24-bookworm-slim`, named by tag and pulled from Docker
Hub. On GitHub's hosted runners those pulls fail from time to time: Docker Hub's token service refuses
the runner's request (`401 Unauthorized`), or limits how often it may pull, and the build fails before
any of CMOKit's own code runs. A tag can also point at a new image any day, so two builds of the same
commit could start from different bases, and nothing in the repository says which base a deployed
renderer was built from.

## Decision Drivers

* A build of a commit pulls nothing that a service outside CMOKit's own accounts can refuse.
* The same commit builds on the same base, and the repository names that base.
* No new secret, account or service to keep.
* Moving to a newer base is a reviewed change, and costs little.

## Considered Options

* CMOKit's own copy in GitHub's container registry, pinned by digest
* A public mirror of Docker Hub, such as Google's
* Signing in to Docker Hub in CI and the deploy

## Decision Outcome

Chosen option: "CMOKit's own copy in GitHub's container registry, pinned by digest", because it is the
only option that takes Docker Hub out of every build, and it needs nothing beyond the token each
workflow run already has.

> The renderer's Dockerfile starts from `ghcr.io/cmokit/node:<tag>@sha256:<digest>`, a copy of the
> official image's linux/amd64 build. The `base-image` workflow makes the copies.

The `base-image` workflow copies the pinned image if CMOKit's copy lacks it, and copies the official
image's newest linux/amd64 build for the same tag, naming its digest in the run's summary. It runs each
week, when a maintainer starts it, and on any push that changes the pin, so a new pin is copied before
CI pulls it. A copy is the official image byte for byte, so its digest is the one Docker Hub publishes
and anyone can check the pin against Docker Hub. Moving the renderer to a newer base is a change to
the Dockerfile's FROM line, reviewed like any other.

### Consequences

* Good, because CI and the deploy pull only from GitHub, signed in with their run's own token.
* Good, because the pin names exactly which official build the renderer runs on.
* Bad, because a newer base, such as one with a security fix, reaches the renderer only when someone
  changes the pin. The weekly run copies it and says so.
* Neutral, because only linux/amd64 is copied: Cloudflare's containers and CI's runners run it, and a
  machine of another architecture builds the image under emulation.

### Confirmation

`npm run check` runs `scripts/base-image.ts check`, which fails unless every Dockerfile in the
repository starts from a copy under `ghcr.io/cmokit` pinned by digest. `scripts/test/base-image.test.ts`
checks how a FROM line is read and how the linux/amd64 build is found in an image index. The workflow
checks each copy by its digest after making it, and fails if the registry holds none by that digest.

## Pros and Cons of the Options

### CMOKit's own copy in GitHub's container registry, pinned by digest

* Good, because it meets every driver.
* Bad, because the copies take room in the registry, a little under 100 MB for each new build.

### A public mirror of Docker Hub, such as Google's

No setup and no secret, and the mirror has no pull limit of its own.

* Good, because it is a one-line change.
* Bad, because CMOKit would depend on a third party it does not control: the mirror can fall behind,
  go down, or serve a changed image, and its being a faithful copy cannot be shown from the repository.

### Signing in to Docker Hub in CI and the deploy

The smallest change, and it raises the pull limit.

* Good, because the Dockerfile stays as it is.
* Bad, because it adds a secret and a Docker Hub account to keep, and the builds still fail whenever
  Docker Hub refuses or limits a pull.

## More Information

**Follow-on obligations.** Someone reads the weekly run's summary and moves the pin when a newer base
matters. CI and the deploy sign in to GitHub's container registry before building the image.

**Reversal cost.** Low: the FROM line goes back to the official tag, and the workflow is deleted.

ADR-0060 is the renderer this image runs.

## Revisit when

A second image is built from an official base, or Docker Hub's pulls from GitHub's runners stop
failing and a maintainer wants newer bases to arrive without a change to the pin.
