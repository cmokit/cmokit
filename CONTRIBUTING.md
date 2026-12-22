# Contributing to CMOKit

Thanks for your interest. Bug reports, documentation fixes and code are all welcome. Everyone taking
part follows the [code of conduct](CODE_OF_CONDUCT.md).

This file covers the **process** of contributing, and deliberately holds no project rules. Those
live in [`CLAUDE.md`](CLAUDE.md) and the [decision records](docs/decisions/README.md); restating
them here would give them a second home to drift from.

## Before you start

Read [`CLAUDE.md`](CLAUDE.md). Every rule in it cites the decision record holding its reasoning. If
a task appears to require breaking a rule, ask rather than working around it.

[How CMOKit fits around a site](docs/explanation/architecture.md) shows the moving parts: the edge
and lifecycle Workers, the site on its host, and the tools behind them.

## Reporting a bug or proposing work

The backlog is the repository's issues, each one of four kinds, with a form for each: **Bug**,
**Enhancement**, **Systems improvement** (refactoring included) and **Maintenance** (required upkeep,
such as security updates and runbook tasks). Pick the form for the kind of work, and
fill in every field, so whoever takes it up can do it without asking. Open an issue before writing
code for anything larger than a fix, so the approach can be agreed before you spend time on it.

**Do not open a public issue for a security vulnerability.** Report it privately, as
[`SECURITY.md`](SECURITY.md) says.

## Taking up work

The maintainer orders the backlog with the labels `P1`, `P2` and `P3`. Take the open issue with the
highest priority and no assignee, the oldest first, and assign yourself before you start. Your pull
request says `Closes #N`, so merging it closes the issue. A coding agent follows the same steps in
[`.claude/skills/pick-up-work`](.claude/skills/pick-up-work/SKILL.md).

A decision that future work should be bound by belongs in a decision record rather than a code
comment. [`docs/decisions/README.md`](docs/decisions/README.md) explains the format and
[`adr-template.md`](docs/decisions/adr-template.md) is the starting point. A new record starts
`proposed`, and only the maintainer accepts one; CI fails a pull request that changes a record's
status alongside anything else.

## Getting started

Four steps. You do the ones that involve credentials or installing software yourself, in your own
terminal, and Claude Code never sees your GitHub credentials. Claude Code does the rest.

1. **Fork** [`cmokit/cmokit`](https://github.com/cmokit/cmokit) and clone your fork. This needs
   `git` and the [`gh`](https://cli.github.com/) CLI, signed in:

   ```bash
   gh auth login                              # once, if you have not already
   gh repo fork cmokit/cmokit --clone --remote
   cd cmokit
   ```

2. **Install** [Node 24](https://nodejs.org/) or later, which brings npm, and
   [Claude Code](https://claude.com/claude-code). A cloud Claude Code session provisions Node for
   you ([Setting up](#setting-up)).
3. **Run Claude Code** in the clone.
4. **Paste this prompt:**

````text
Set me up to contribute to CMOKit. Do not use any GitHub credentials, and do not commit, push or
open pull requests. Go one step at a time, and wait for me where a step needs me.

1. Read CLAUDE.md and CONTRIBUTING.md.
2. Verify that Node is 24 or later. Tell me exactly what is missing; do not work around it. Then
   run `npm ci`.
3. Run `npm run check` and `npm test`, then `npm run build` and `npm run build:starter`.
4. Report each step's result, and anything you could not do, with the error output.
````

When you have a change ready, ask Claude Code to commit it on a branch, then push and open the pull
request yourself from your terminal ([Opening a pull request](#opening-a-pull-request)):

```bash
git push -u origin <branch>
gh pr create --repo cmokit/cmokit
```

## Setting up

The prompt above does this for you. This is the reference for what it installs and why, and for
doing it by hand.

You need Node 24 or later. Everything else comes from npm:

```bash
npm ci
```

**Using Claude Code?** Any Claude Code environment with outbound network access works, cloud or
local. A cloud session is provisioned by the SessionStart hook in `.claude/settings.json`, which
runs [`scripts/cloud-session.ts`](scripts/cloud-session.ts): it installs the Node 24 that script
pins, after checking its checksum, puts it first on the path, and runs `npm ci` when the lockfile
has changed. That hook does nothing locally, so a local session needs Node 24 installed first.

**Hosts it needs to reach:**

| For | Host |
|---|---|
| Node 24, in a cloud session | `nodejs.org` |
| The dependencies (`npm ci`) | `registry.npmjs.org` |

A cloud environment's default allow list already has the npm registry, and reaches GitHub through
its own proxy. To paste into a custom allow list, keeping the default list too:

```
nodejs.org
```

Nothing here needs a secret. Building and testing CMOKit calls no vendor: the tests use stand-ins
for PostHog, SendGrid and Cloudflare.

## Running the checks

```bash
npm run format  # formats the code with Prettier
npm run check   # types, formatting, lint, the decision records, the package boundaries, the generated pages, unused code
npm test        # every package's tests, with Node's test runner, each area's coverage floor, and your change's own lines
npm run mutation  # mutates your change's lines in the packages, and names each mutant no test fails on
npm run build && npm run build:starter
npm run test:workers  # each Worker in Cloudflare's local runtime, after the build
npm run flows:coverage  # the recorded flows, holding what they cover to its floor
```

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs these on every pull request, with the
recorded flows and the renderer's image, and is the authority on what has to pass: its All gates check
must pass before a pull request can merge (ADR-0065).

Some documents are generated from source: their first line names the script that writes them, and
`npm run check` fails when one is stale. After changing what one describes, edit its script, run
`npm run docs`, and commit both.

## Opening a pull request

- Work on a branch of your fork. Never commit to `main`.
- Open the pull request from your fork against `cmokit/cmokit`.
- One logical change per commit, with a subject line that says what is now true.
- Fill in the pull request template: what was true before, what is true after, and why.
- If the change alters what a published package ships, add a changeset with `npx changeset`: the
  packages, a patch or minor bump for each (a minor for a breaking change, while they are 0.x), and
  one line for the release notes. If it needs no release, add `npx changeset --empty`.
- If it changes an MCP tool or a published package's types, run `npm run build && npm run contracts`
  and commit `docs/contracts/` with it.
- Cite the requirement or `ADR-` id when a change implements or follows one. Requirement ids are
  defined in [`requirements.md`](docs/product/requirements.md).
- Say which checks you ran locally, and flag anything you could not verify.
- If part of the work is incomplete or blocked, say so. Scaling work down is a maintainer's call
  rather than something to do quietly.

## Review

When a pull request is ready to merge, the maintainer adds the `merge` label, and a reviewing model
checks it against `CLAUDE.md` and [`REVIEW.md`](REVIEW.md) and comments with what it found. It can
only hold a pull request back; whether one may merge without the maintainer is decided by a fixed
policy that reads no prose (ADR-0038).

A maintainer will review, and [`.github/CODEOWNERS`](.github/CODEOWNERS) names the paths that always
wait for one: CI, the rules and records, sign-in, the stored data's shape, and hosted CMOKit. Expect as many questions about reasoning as about code: *which record
does this follow, and does it still hold?* is the substance of the review.

## Releasing

Maintainers only (ADR-0070). `npm run release` turns the changesets into new versions and changelogs;
commit the result as a release pull request that changes nothing else. When it merges and CI passes,
[`.github/workflows/publish.yml`](.github/workflows/publish.yml) stages each new version on npm, then
tags it and creates its GitHub release. Nothing is live until a maintainer approves each staged version
under two-factor authentication, on npmjs.com (Staged Packages) or with `npm stage approve <stage-id>`.
A cloud session cannot complete that sign-in, so approvals are made from a maintainer's own machine.

## Licensing

CMOKit is [Apache 2.0](LICENSE). Contributions are accepted under the same license, which
Apache 2.0 § 5 makes the default. There is no separate CLA to sign, and no sign-off line to add
(ADR-0069).
