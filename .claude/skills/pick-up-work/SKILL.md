---
name: pick-up-work
description: Finds the next piece of CMOKit work in the repository's GitHub issues and takes it from issue to pull request. Use when asked what to work on next, to pick up or start the next issue, or to work on a given issue number.
---

# Picking up work

The backlog is the repository's open issues, ordered by the maintainer with `P1`, `P2` and `P3`
(ADR-0079). Follow these steps in order. `CLAUDE.md` and the decision records still bind every one.

## 1. Find the next issue

Unless you were given an issue number, list the open issues with no assignee, and take the one with
the highest priority label, `P1` then `P2` then `P3`, the oldest first:

```bash
gh issue list --repo cmokit/cmokit --state open --search "no:assignee label:P1 sort:created-asc" --limit 1
```

Repeat with `P2`, then `P3`, if none is found. An issue with no priority waits for the maintainer;
never take one, and never set or change a priority yourself.

## 2. Read before anything else

Read the issue whole, then every requirement, decision record, plan, mockup and file it links to.
Its kind is its label: `bug`, `enhancement`, `systems improvement` or `maintenance`.

If the issue does not say what done is, or you would have to guess at it, comment on the issue with
your question and take the next one. Never build on a guess.

## 3. Take it

Assign yourself, so no one else takes it, then branch from an up-to-date `main`:

```bash
gh issue edit <N> --repo cmokit/cmokit --add-assignee @me
git fetch origin && git switch -c <short-name> origin/main
```

One issue, one branch, one pull request. At most one of your pull requests is open at a time.

## 4. Do it

Build to `CLAUDE.md`: the test that fails without the change first, then the change, then
`npm run check` and `npm test`. A new rule is a new decision record, which starts `proposed`. A
change to what is on screen is shown as a mockup and approved before it is built.

## 5. Open the pull request

Fill in `.github/pull_request_template.md`. Its first line is `Closes #<N>`, so merging the pull
request closes the issue. Open it ready for review, never as a draft, and stop: only a maintainer
merges.

## Along the way

- Work you find that is not this issue's becomes a new issue, through the file-an-issue skill, with
  no priority.
- A security weakness is never an issue, a comment or a pull request's description. Report it
  privately, as `SECURITY.md` says.
- If you stop before the pull request, unassign yourself and say on the issue where you left it.
