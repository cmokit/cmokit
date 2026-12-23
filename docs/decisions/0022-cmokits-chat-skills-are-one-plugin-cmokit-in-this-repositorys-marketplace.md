---
status: "proposed"
kind: "requirement-driven"
date: 2026-11-30
decision-makers: [maintainer]
---

# ADR-0022: CMOKit's chat skills are one plugin, cmokit, in this repository's marketplace

**Requirements served:** `AGT-02`, `AGT-03`, `HST-08`, `CNT-21`, `CNT-22`, `CNT-27`.

## Context and Problem Statement

CMOKit's skills for Claude's chat (`content`, `brand-sprint` and `paid`) serve a person who is not a
developer, in claude.ai and the Claude mobile app (`CNT-22`), alongside any other plugins they use
(`HST-08`), with or without any of the engine configured (`CNT-21`). `AGT-02` has CMOKit ship a skill
that teaches a coding agent to use it, with a local MCP server, `cmokit mcp`, on stdio (ADR-0013);
that skill is not built. `AGT-03` has the starter give a product the means to ship its own plugin.

In Claude's chat, on the web, desktop and mobile, a plugin's skills, commands and remote connectors
work, but its local MCP servers, agents and hooks are ignored. A person adds a plugin marketplace from
a Git repository, and installs plugins from it one by one. A plugin's skills are named after it, so a
skill reads as `<plugin>:<skill>`.

## Decision Drivers

* A creator installs one thing, named for the product.
* Everything a creator installs works in chat.
* One place to publish, in step with the server, with no version of its own.
* Content works with none of the engine configured (`CNT-21`).

## Considered Options

* One plugin, `cmokit`, in this repository's marketplace
* A plugin for each kind of work, such as a content plugin beside a coding-agent plugin
* Something the starter ships into each site, under `AGT-03`
* A separate repository of its own
* A version in the plugin's manifest

## Decision Outcome

Chosen option: "One plugin, `cmokit`, in this repository's marketplace", because a creator installs
one thing named for the product, and every skill in it works in chat.

> This repository is a plugin marketplace, `cmokit`, with one plugin, also `cmokit`. It holds the
> chat skills, named `cmokit:content`, `cmokit:brand-sprint` and `cmokit:paid`, and declares CMOKit's
> remote MCP server, hosted or self-hosted (ADR-0029). It has no local server, so everything in it
> works in chat, and it needs none of the engine's packages or configuration. Where `AGT-02`'s
> coding-agent skill and its local server go is decided when that skill is built, against these
> drivers. A coding agent may also connect to the content server, to read a customer's brand context
> for the variant pages it writes (`CNT-27`); experiments work without it. The plugin carries no
> version: its version is the commit, so every install, Claude Code's included, follows the skills as
> they merge, in step with the server they call.

### Consequences

* Good, because a creator installs one plugin and its skills read as CMOKit's.
* Good, because a new chat skill joins the plugin and asks nothing more of the person.
* Bad, because every skill in the plugin loads for everyone who installs it, so a skill most creators
  don't use still sits in their chat.
* Good, because a skill and the server tool it calls change together, and no install keeps an old
  skill against a new server.
* Bad, because a Claude Code install updates only once its person turns on auto-update for the
  marketplace or updates it by hand.
* Neutral, because the plugin was renamed from its first name before launch, when only the
  maintainer had it installed.

### Confirmation

A check fails the build if the plugin declares a local MCP server, or if its manifest pins a
version.

## Pros and Cons of the Options

### One plugin, `cmokit`, in this repository's marketplace

* Good, because it meets every driver.
* Bad, because the plugin grows with every skill, and none can be left out.

### A plugin for each kind of work, such as a content plugin beside a coding-agent plugin

* Good, because a creator's chat would never carry a coding skill, nor a coding agent a content one.
* Bad, because only one such plugin exists, so its name says less than the product's would.
* Bad, because a creator who wants another kind of work has to find and install another plugin.

### Something the starter ships into each site, under `AGT-03`

* Good, because a site created from the starter would have it from the start.
* Bad, because `AGT-03` is for a product's own plugin, and this plugin is CMOKit's; a copy in each
  site never gets fixes.
* Bad, because most creators never touch a repository, so they would never see it.

### A separate repository of its own

* Good, because a creator browsing it sees only the plugin.
* Bad, because the server and the skills change together and would be released from two places.

### A version in the plugin's manifest

* Good, because an install names exactly what it holds.
* Bad, because a Claude Code install stays on its first copy until the version changes, so every skill
  change would need a version change too, or the skill and the server drift apart.
* Bad, because Claude's apps ignore it and update on every merge, so the version would describe only
  Claude Code's copies.

## More Information

Sources: Anthropic's [plugins overview](https://claude.com/docs/plugins/overview) and
[plugin platform support](https://claude.com/docs/plugins/platform-support), read on 2026-10-30.

**Follow-on obligations.** CLAUDE.md lists the packages; the plugin and the marketplace manifest need
a line of their own there once this record is accepted.

**Reversal cost.** Low: a plugin can be split or renamed, and a person reinstalls.

## Revisit when

* The plugin carries skills that most of the people who install it don't use.
* Claude's chat starts loading local MCP servers.
