---
status: "proposed"
kind: "substrate"
date: 2026-12-22
decision-makers: [maintainer]
---

# ADR-0079: The backlog is GitHub issues of four kinds, ordered by priority labels the maintainer sets

## Context and Problem Statement

CMOKit's known work lived outside the repository: in plan files, in a private list of review findings
and in conversation. A second developer, or their coding agent, could not see what work is known,
what is in progress and by whom, or when it was done, and so could not work out the next thing to do
from the repository alone. The project wants no tool beyond the repository and GitHub.

## Decision Drivers

* A developer's coding agent, given the repository, finds the next piece of work and everything it
  needs to do it, with no one telling it.
* As much of the capacity as possible goes to enhancements.
* Who is doing what, and when each piece was done, is recorded where the work is.
* Only the maintainer decides the order of the work.
* No tool beyond the repository and GitHub.
* Security findings are never public before they are fixed.

## Considered Options

* GitHub issues of four kinds, each with its own form, ordered by priority labels the maintainer sets
* GitHub issues, ordered by one pinned issue that ranks the others
* Text files in the repository, one per item, with owner and status lines
* GitHub issues copied into the repository by a workflow

## Decision Outcome

Chosen option: "GitHub issues of four kinds, each with its own form, ordered by priority labels the
maintainer sets", because it records who and when without anyone keeping it by hand, an agent reads
it with the tools it already has, and it adds nothing to keep in step.

> The backlog is the repository's open issues. Each is one of four kinds of work, labelled `bug`,
> `enhancement`, `systems improvement` or `maintenance`, and filed through that kind's form, which
> asks for what an agent needs to do it without asking anyone. The maintainer alone sets an issue's
> priority, `P1`, `P2` or `P3`, and an issue with none waits for them. The next piece of work is the
> open issue with the highest priority and no assignee, the oldest first. Whoever takes it assigns
> themselves; the pull request that does it says `Closes #N`, so its merge closes the issue.

The four kinds of work are those of systems thinking, as *The Phoenix Project* names them:
- **Enhancement:** something CMOKit should do for the people who use it.
- **Bug:** CMOKit does something other than it should.
- **Systems improvement:** a change to how CMOKit is built, tested, released or run, refactoring and
  aging code included, that prevents bugs or outages or automates required maintenance.
- **Maintenance:** required system maintenance: a Dependabot alert, a fix for a vulnerability, an
  update to a system component such as Node or a base image, or a task of the daily or monthly
  runbook that SOC 2 requires.

Their purpose is the most capacity for enhancements. Systems improvements are chosen to remove the
causes of bugs and outages and to automate required maintenance, so less of the work is either. An
issue's kind is what the work is, not where it came from: a code review finding may be a bug, a
systems improvement or a missed maintenance step, and a missed step that could be automated is also
a systems improvement, linked to it.

A security finding is never an issue while it is open. It goes to a private security advisory, as
`SECURITY.md` says, and the pull request that fixes it says nothing of the weakness.

### Consequences

* Good, because an agent finds and does the next piece of work from the repository and GitHub alone.
* Good, because assignment and merge record who did what and when, with no one keeping a status by hand.
* Good, because every issue states its problem and how to know it is done, since its form requires it.
* Good, because the kinds show where the capacity goes, so the maintainer can spend it on what frees
  more of it for enhancements.
* Bad, because the order is only as current as the maintainer's last pass over the labels.
* Bad, because three levels order the work only coarsely; within one, the oldest comes first.
* Neutral, because issues live in GitHub, outside the repository, so they are not reviewed in a pull
  request.

### Confirmation

`.github/ISSUE_TEMPLATE/` holds one form per kind, each applying its kind's label, and turns blank
issues off. The steps live in two project skills, `.claude/skills/pick-up-work/` and
`.claude/skills/file-an-issue/`, which Claude Code loads when the work calls for them and any agent
can read; `CLAUDE.md` names both. The pull request template opens with `Closes #N`.

## Pros and Cons of the Options

### GitHub issues of four kinds, each with its own form, ordered by priority labels the maintainer sets

* Good, because each form asks what its kind of work needs: steps for a bug, acceptance criteria for an
  enhancement, the bugs, outages or manual maintenance a systems improvement removes, and for
  maintenance the alert or runbook item it answers and whether it could be automated.
* Good, because a label is one query for an agent.
* Bad, because the order within a priority is by age, not by choice.

### GitHub issues, ordered by one pinned issue that ranks the others

* Good, because the maintainer sets an exact order.
* Bad, because the ranked list is a second record of every issue, kept in step by hand.

### Text files in the repository, one per item, with owner and status lines

* Good, because every change to the backlog is reviewed in a pull request.
* Bad, because who and when are kept by hand, and two developers taking items collide in merges.

### GitHub issues copied into the repository by a workflow

* Good, because the backlog is also in the repository.
* Bad, because the copy can drift from the issues, and a second record helps no one.

## Revisit when

* A second maintainer orders the work too.
* The backlog outgrows three priority levels, and order within a level matters.
