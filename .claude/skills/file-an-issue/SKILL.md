---
name: file-an-issue
description: Files a CMOKit backlog issue of the right kind (bug, enhancement, systems improvement or maintenance) with everything an agent needs to do it. Use when asked to file, open or write up an issue, add something to the backlog, or record work found along the way.
---

# Filing an issue

Every piece of known work is an issue of one of four kinds, each with its own form in
`.github/ISSUE_TEMPLATE/` (ADR-0079). The four kinds exist for one purpose: the most capacity for
enhancements. Systems improvements are chosen to remove the causes of bugs and outages and to
automate required maintenance, so less of the work is either.

## 1. Pick the kind by what the work is

- **Bug** (`bug.yml`): CMOKit does something other than it should.
- **Enhancement** (`enhancement.yml`): something CMOKit should do for the people who use it.
- **Systems improvement** (`systems-improvement.yml`): a change to how CMOKit is built, tested,
  released or run, refactoring and aging code included, that prevents bugs or outages or automates
  required maintenance.
- **Maintenance** (`maintenance.yml`): required system maintenance only: a Dependabot alert, a
  vulnerability fix, an update to a system component such as Node or a base image, or a task of the
  daily or monthly runbook that SOC 2 requires.

The kind is what the work is, not where it came from: a code review finding may be a bug, a systems
improvement or a missed maintenance step. A maintenance step that could be automated also gets a
systems improvement issue to automate it; link each from the other.

## 2. Fill in every field of that kind's form

Each issue stands alone: whoever takes it up does it from the issue and what it links to, asking no
one. Read the form's file for its fields, and write each one:

- The problem in plain words, with what shows it.
- What done is, as a check or test that fails now and will pass.
- The area, and links to the requirement ids, decision records, plans, mockups and files it touches.

File it with the form's own label, and the form's fields as headings in the body:

```bash
gh issue create --repo cmokit/cmokit --label "<kind label>" --title "<what is wrong or wanted, in plain words>" --body-file <file>
```

## 3. What never goes in an issue

- A priority. Only the maintainer sets `P1`, `P2` or `P3`.
- A security weakness, before it is fixed. Report it privately, as `SECURITY.md` says.
- Tokens, keys, secrets, real people's names, customers' content, or campaign and marketing work.
