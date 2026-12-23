---
status: "proposed"
kind: "requirement-driven"
date: 2026-12-22
decision-makers: [maintainer]
---

# ADR-0081: A card's tap carries one key, and the content server applies it once

**Requirements served:** `CNT-34`.

## Context and Problem Statement

A tap on a card goes to CMOKit at the card's own address first, and through the host when the card
can't reach CMOKit or reads nothing back (ADR-0049). A tap can reach CMOKit, be saved, and lose its
answer on the way back, for example on a dropped connection or a cut-off body. The card then makes the
same call through the host, and CMOKit applies it a second time. An approval made twice can spend a
boost twice, or approve a brief over newer edits.

Nothing in the call says it's the same tap, so CMOKit can't tell a tap made again from a new one.

## Decision Drivers

- A tap is applied once, however many ways it arrives.
- The host's path stays, since some hosts refuse or skip a card's call (ADR-0049).
- No change to any tool's arguments, which Claude also sends.
- A new tap, made on purpose, still runs.

## Considered Options

- One key per tap in the call's `_meta`, kept with the answer in the brand's store
- No retry through the host once the tap's request was sent
- Each tool made idempotent on its own

## Decision Outcome

Chosen option: "One key per tap in the call's `_meta`, kept with the answer in the brand's store",
because it makes every tap safe to send again without changing a tool, and keeps the host's path for
the hosts that need it.

> `callTool` gives each tap a random key and sends it in `_meta` as `cmokit/key` on every way the tap
> goes. The content server keeps, in the brand's store, the person, the key, the tool and the answer,
> for as long as a tap's address lasts. A call with a key it has seen gets the first answer and runs
> nothing; while the first still runs, the second waits for it. A call that broke is not kept, so the
> same key runs again. A call with no key runs as before.

### Consequences

- Good, because a lost answer no longer makes a tap happen twice.
- Good, because no tool's arguments change, and Claude's own calls are untouched.
- Bad, because each tap writes a row to the brand's store, kept for as long as a tap's address lasts, an hour (ADR-0089).
- Neutral, because a tap made again while the first runs past ten seconds is told CMOKit is still
  saving it, instead of running it twice.

### Confirmation

Tests in `taps.test.ts` send one tap at the card's address and again through the host with the same
key, and check the tool ran once and both got the first answer, that another key runs again, and that
a call that broke runs again. `card-call.test.ts` checks the card sends the same key on both ways and a
new key for each tap. CLAUDE.md requires every card call to go through `callTool`.

## Pros and Cons of the Options

### One key per tap in the call's `_meta`, kept with the answer in the brand's store

- Good, because it covers every tool at once.
- Good, because the brand's store already serializes the brand's calls, so the key check can't race
  itself.
- Bad, because it keeps a small table of recent taps.

### No retry through the host once the tap's request was sent

- Good, because nothing is kept.
- Bad, because a request that never reached CMOKit looks the same to the card as one whose answer was
  lost, so the card would refuse to retry taps that saved nothing.

### Each tool made idempotent on its own

- Good, because some tools already are.
- Bad, because every write tool would need its own rule, and a new tool could miss one; an approval
  made twice can't always tell the second from a real second approval.

## More Information

**Follow-on obligations.** A card that calls a tool another way than `callTool` loses this; CLAUDE.md
says not to.

**Reversal cost.** Low: the key is optional, and dropping it brings back the earlier behavior.

## Revisit when

- MCP Apps hosts give a card's call an idempotency key of their own.
- The table of recent taps grows enough to matter in a brand's backup.
