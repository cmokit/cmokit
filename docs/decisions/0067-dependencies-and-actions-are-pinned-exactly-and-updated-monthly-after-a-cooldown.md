---
status: "proposed"
kind: "substrate"
date: 2026-12-19
decision-makers: [maintainer]
---

# ADR-0067: Dependencies and actions are pinned exactly, and updated monthly after a cooldown

## Context and Problem Statement

npm dependencies were pinned by `package-lock.json`, and the renderer's base image by digest
(ADR-0063), but every GitHub Action was named by a moving tag such as `actions/checkout@v5`, which
its owner can point at any commit. The deploy and publish jobs, which hold CMOKit's Cloudflare token
and can publish its npm packages, ran those actions. The publish job also installed `npm@latest`.
Nothing proposed updates, so pins went stale until someone noticed, and the deploy job's token was in
the environment of every step, including `npm ci`, where a dependency's install script runs.

## Decision Drivers

* Nothing a workflow runs changes unless a pull request changes it.
* Updates arrive on their own, tested by CI like any other change.
* A release has time to be caught and pulled before CMOKit takes it.
* A secret reaches only the steps that use it.
* The same setup as CFOKit's, which already works this way.

## Considered Options

* Pin everything exactly; Dependabot proposes updates monthly, after a cooldown, grouped by ecosystem
* Moving tags for actions; Dependabot for npm only
* Pin exactly and update by hand

## Decision Outcome

Chosen option: "Pin everything exactly; Dependabot proposes updates monthly, after a cooldown",
because it keeps every run reproducible and still keeps the pins current without anyone's time.

> Every action a workflow uses is pinned to a full commit SHA, with its version in a comment. npm
> dependencies are pinned by `package-lock.json`, a tool a workflow installs by its exact version,
> and the renderer's base image by digest. Dependabot proposes updates to npm and Actions each
> month, minor and patch together in one pull request per ecosystem, a major alone. It proposes a
> release only once it has been public for 7 days, 30 for a major npm package. Security updates
> ignore the schedule and the cooldown. A secret goes only to the steps that use it.

`.github/dependabot.yml` holds the schedule, cooldowns and groups. Dependabot's pull requests are the
one exception to one open pull request at a time; each passes All gates like any other (ADR-0065).
The deploy job gives the Cloudflare token only to the steps that call Cloudflare, never to installing
or building, and deletes its secrets files even when a step fails.

### Consequences

* Good, because a compromised or retagged action can't reach a workflow until a pull request moves its
  pin, and the pull request shows the change.
* Good, because a release pulled within a week of publishing never reaches CMOKit.
* Good, because a dependency's install script never sees the Cloudflare token.
* Bad, because a fix that is not a security fix waits up to a month and a week.
* Neutral, because pins read as SHAs, with the version only in a comment.

### Confirmation

zizmor, in CI (ADR-0068), fails a workflow whose action is not pinned to a commit, or which keeps
credentials it doesn't need. A reviewer checks that a new secret is set on a step, not a job.

## Pros and Cons of the Options

### Pin everything exactly, with monthly updates after a cooldown

* Good, because every run uses what a pull request last approved.
* Bad, because Dependabot's monthly pull requests need a merge each month.

### Moving tags for actions, Dependabot for npm only

* Good, because there are fewer update pull requests.
* Bad, because an action's owner, or anyone who takes over their account, changes what CMOKit's
  deploy runs without CMOKit seeing it.

### Pin exactly and update by hand

* Good, because nothing opens pull requests on its own.
* Bad, because pins go stale and security updates wait for someone to notice.

## More Information

**Follow-on obligations.** A new workflow pins each action by SHA. A new secret is given to the
steps that use it. A new ecosystem, such as a Docker image taken from outside CMOKit's own copy, gets
an entry in `.github/dependabot.yml`.

**Reversal cost.** Low: pins and the Dependabot file can change in an afternoon.

CFOKit's `.github/dependabot.yml` is the model: the same schedule, cooldowns and groups.

## Revisit when

* GitHub makes action tags immutable for every action CMOKit uses.
* A week's cooldown holds back a fix CMOKit needed and no advisory covered.
