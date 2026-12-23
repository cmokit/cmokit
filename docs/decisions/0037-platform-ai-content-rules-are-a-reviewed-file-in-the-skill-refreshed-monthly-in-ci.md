---
status: "proposed"
kind: "requirement-driven"
date: 2026-10-31
decision-makers: [maintainer]
---

# ADR-0037: Platforms' rules on AI-made content are a reviewed file in the content skill, refreshed monthly by a model in CI that proposes a pull request

**Requirements served:** `CNT-18`, `CNT-29`, `CNT-30`, `CNT-31`, `HST-09`, `NFR-05`.

## Context and Problem Statement

Before a piece is drafted or handed off for posting, how its media was made is checked against each
target platform's current rules on content made with AI, and a prohibited use stops the hand-off
(`CNT-29`). The light check, which never blocks, no longer carries AI disclosure (`CNT-18`). The
rules change often: Instagram added an AI-generated profile label in August 2026, TikTok's community
guidelines were revised in August 2026, and Article 50 of the EU's AI Act applies from August 2026.
Many of the sources are news or vendor posts, and several platforms' own pages refuse automated
fetches. So each rule carries its own source, quoted evidence, date and status, and the rules are
checked every month by a process a person reviews (`CNT-30`).

The rules are the same for every customer, so checking them is one global job, not per-customer
inference: CMOKit's hosted services still run no model (`HST-09`), and each person's own Claude does
the per-piece work. The job needs the project's own model key, a secret of the CI environment
(`NFR-05`).

## Decision Drivers

* The rules reach every piece, in every person's Claude, with no server.
* Each rule says where it came from and how sure it is, so the skill never overstates it.
* A change to a rule is a diff a person reviews before anyone relies on it.
* No model is called in a month when nothing changed.
* The model that reads untrusted pages can change nothing but the two data files.

## Considered Options

* A plain markdown file in the skill, with a sources file beside it; a monthly CI job that hashes
  each source's main text and, only when something changed, runs Claude Code to update the file and
  opens a pull request
* The rules written into the skill's own instructions, updated by hand
* The rules served by the content server, from storage
* No stored rules: each person's Claude looks up the platforms' pages every time
* A monthly job that only detects changes and alerts a maintainer, with no model

## Decision Outcome

Chosen option: "A plain markdown file in the skill, with a sources file beside it; a monthly CI job
that hashes each source's main text and, only when something changed, runs Claude Code to update
the file and opens a pull request", because it keeps the rules where the skill reads them, makes
every change a reviewed diff, and spends a model call only when a source moved.

> `references/ai-content-policies.md` in the content skill holds the asset levels and one entry per
> rule, each with its source, quoted evidence, `verified_on` and `status`; `policy-sources.json`
> lists the monitored pages with a hash of each one's main text. The skill reads the file before a
> piece is drafted or handed off for posting, adds an AI check to each piece, gives no hand-off card
> on a prohibited use, and says when a rule is stale or unverified. On the 1st of each month, and by
> hand, a workflow runs `scripts/policy-refresh.ts`, which fetches each page, hashes its main text,
> and marks a page it cannot read unfetchable. It sets the file's `as_of` to the run's date, and
> dates each current entry whose sources were all read and unchanged as verified that day. Only when
> a source changed or became unreadable does Claude Code, pinned by commit and given read-only
> repository access and no shell, follow `references/REFRESH.md` to update what the sources say;
> re-reading an unchanged page would give it the same answer. A second job, with no model, opens a
> pull request on every run, so a quiet month leaves a reviewed record too, and starts CI on its
> branch, so All gates shows on it without anyone pushing; nothing is pushed to the default branch or
> merged by the workflow. The pull request lists, for a person to read in a browser
> before merging, every entry still awaiting verification and every entry resting on a page the
> script could not read. The skill treats an entry not verified within 45 days as unsettled.
>
> The paid skill's `references/meta.md` and `linkedin.md`, its setup notes and browser guides, use the
> same entry fields with a `policy-sources.json` of their own, and the same run checks and proposes
> them (ADR-0054).>
> The content skill's research references (`channels-and-analytics.md`, `experiments-and-timing.md`,
> `content-marketer-craft.md`, `emotional-connection.md` and `facilitation.md`) hold findings, not
> rules, from news, vendors, practitioners and studies whose pages do not change when the finding
> does, so hashing their sources would show nothing. Each instead names its `as_of`, how often it is
> reviewed and the date of the next review: monthly for the platforms, quarterly for experiments,
> yearly for the rest (`CNT-31`). The same run lists, in its pull request, each file whose review date
> has passed, and the model step leaves them alone; a person, or Claude when asked, redoes that file's
> research and proposes it by pull request. The skill says a file past its date is due for review and
> gives its findings as of their date.

A monthly refresh:

```mermaid
sequenceDiagram
  autonumber
  participant G as GitHub Actions, monthly or by hand
  participant R as policy-refresh.ts
  participant W as Platform policy pages
  participant M as Claude Code action, sonnet
  participant P as propose job, no model

  G->>R: check job, contents read
  R->>W: fetch each source in policy-sources.json
  R->>R: hash the main text, mark thin pages unfetchable
  R->>R: date the rules found unchanged, list the unread ones for a person
  alt A source changed, or became unfetchable
    R->>M: follow REFRESH.md, no shell
    M->>W: read the changed pages
    M->>M: edit the rules file, write the PR text
  end
  G->>P: the workspace as an artifact
  P->>P: branch, commit, push
  P-->>G: a pull request every run, never merged
  P->>G: dispatch CI on the branch, so All gates shows on the pull request
```

### Consequences

* Good, because the rules travel with the skill and need no server, connector or store.
* Good, because every change to a rule is reviewed with its evidence before it ships.
* Good, because a quiet month costs no model call, and still leaves a reviewed record, so the
  skill's freshness check follows the last check, not the last change.
* Bad, because a person's rules are as current as their copy of the plugin.
* Bad, because a person reviews a pull request every month, even a quiet one, and reads in a browser
  the pages that refuse automated fetches: TikTok's support page, Meta's Transparency Center and
  EUR-Lex hold eight of the rules.
* Bad, because a pull request opened with the workflow's own token starts no workflow, so the
  propose job starts CI on the branch itself by a dispatch, which that token may make. That run
  checks the branch as a push to main is checked, without the gates only a pull request event has:
  the mutants in changed lines and the review of added dependencies, which a refresh's Markdown and
  JSON give them nothing to check.

### Confirmation

Tests of `scripts/policy-refresh.ts` assert that navigation and scripts do not change a page's
hash, that a changed main text is detected, that an unreadable page is unfetchable and keeps its
last hash, that the model step runs only when a source changed or became unfetchable, never for
pending entries alone, that a run dates only the current entries whose sources were all read and
unchanged, and that a research reference past its review date, or naming none, is listed. The workflow's permissions are checked in review.

## Pros and Cons of the Options

### A plain markdown file in the skill, with a sources file beside it; a monthly CI job that hashes each source's main text and, only when something changed, runs Claude Code to update the file and opens a pull request

* Good, because it meets every driver.
* Bad, because the model step depends on the project's own model key and its cost.

### The rules written into the skill's own instructions, updated by hand

* Good, because there is nothing to run.
* Bad, because nothing notices when a platform changes a rule, and prose carries no provenance or
  status for the skill to report.

### The rules served by the content server, from storage

* Good, because a change would reach everyone at once, without a plugin update.
* Bad, because it adds a store and a tool for data that is the same for everyone, and the skill
  would fail without the connector.

### No stored rules: each person's Claude looks up the platforms' pages every time

* Good, because the rules would always be as fresh as the pages.
* Bad, because every piece would cost every person a search, results would vary, and pages that
  refuse fetches would leave nothing at all.

### A monthly job that only detects changes and alerts a maintainer, with no model

* Good, because it needs no model key.
* Bad, because a maintainer then reads every changed page and edits every entry by hand each month.

## More Information

Sources: Anthropic's [claude-code-action](https://github.com/anthropics/claude-code-action), read at
v1.0.266, and Claude Code's [model configuration](https://code.claude.com/docs/en/model-config).

**Follow-on obligations.** A workload identity federation rule in the project's own Anthropic
organization that accepts this repository's GitHub OIDC tokens, named by the repository variables
`ANTHROPIC_FEDERATION_RULE_ID` and `ANTHROPIC_ORGANIZATION_ID`, so no API key is stored; the
repository setting that lets GitHub Actions create pull requests; and the plugin's manifest, which
ADR-0022 describes.

**Reversal cost.** Low: the data file stands on its own, and the workflow can be removed without
touching it.

## Revisit when

* Most entries stay unfetchable for two refreshes running, so the fetch needs another route.
* The rules change more often than monthly for the platforms customers use.
* A platform publishes its AI rules in a form meant for machines to read.
