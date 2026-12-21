---
status: "proposed"
kind: "requirement-driven"
date: 2026-12-21
decision-makers: [maintainer]
---

# ADR-0078: Every card follows nine rules of one design

**Requirements served:** `CNT-34`, `CNT-37`.

## Context and Problem Statement

Each card Claude shows (ADR-0049) was designed on its own, one feature at a time. The brief card
showed the same storyboard in the chat as on a full screen, so a short decision came with a long read.
An older copy of a card, higher in the chat, kept its buttons, and acted on a brief that had changed
since. Approve all did not say what it would save, and approving each change in turn ended on a card
with nothing to do next. A tap that could not run failed with no reason, or with an error that was not
one. Nothing written held the cards to one design, so each new card could repeat any of this.

## Decision Drivers

* A person decides on a card in seconds, on a phone, and trusts it only if it shows what is true now.
* Nothing a person approved is lost or changed without them seeing it first.
* Every step ends where the next one starts, and says who does it.
* Each new card, and each change to one, is checked against the same rules.

## Considered Options

* Nine rules every card follows, written here and named in `CLAUDE.md`
* A design document of its own, outside the decision records
* Each card designed on its own, approved by its mockup alone

## Decision Outcome

Chosen option: "Nine rules every card follows, written here and named in `CLAUDE.md`", because a rule
the repository's instructions name is read before every change, and a record keeps why.

Every card follows these:

1. **One step per card.** A card has one main button, and its words say what happens next, as
   "Approve 2 changes" or "Record the voiceover".
2. **Shows what is saved now.** A card reads what it shows when it is drawn (ADR-0049). An older copy
   of the same thing, higher in the chat, says it was replaced by the newer card and has no buttons.
3. **Says what a button changes, before and after.** The words beside a button say what the tap
   saves and what stays as it is; after the tap, the card shows what changed.
4. **Finishing a step leads straight to the next.** The card turns to the next step in place, and
   never ends on a card with nothing to do.
5. **Says what happens next, and who does it.** After each step, one line says what comes next: what
   the person does, or what CMOKit does and when it tells them.
6. **Never loses approved work without a warning.** A change that sends approved work back for
   approval, or makes the person record something again, says so and what stays approved, before it
   saves.
7. **Short in the chat, full screen to read or edit.** The card in the chat holds the decision. The
   whole of what it is about, and any editing, opens full screen. Whatever stayed the same since the
   last approval is folded, one tap from being read.
8. **No false errors and no dead ends.** A tap that cannot run says why and offers the way on. What
   the card cannot do is asked of Claude in the chat, and the card says so.
9. **Plain words, and only names the person sees on screen.** No internal names, and no new wording
   without the maintainer's word.

### Consequences

* Good, because each card can be checked against nine lines, in review and in its flow (ADR-0057).
* Good, because a person learns one pattern and finds it on every card.
* Bad, because a card that does several things today becomes several steps, each its own card or
  view.
* Neutral, because the rules say what a card does, not how it looks: the design system and each
  card's mockup still set that.

### Confirmation

Review checks each change to a card against the nine rules. The flows in `e2e/` check the parts a
browser can: each card's one main button, the full-screen view, the next step after a tap, and the
reason a tap that saved nothing gives. `packages/content/test/fresh.test.ts` checks that every copy of
a card reads what is saved now, and that an older copy knows it was replaced.

## Pros and Cons of the Options

### Nine rules every card follows, written here and named in `CLAUDE.md`

* Good, because the rules are read before every change, and the record keeps why.
* Good, because a later change to a rule is a superseding record, with the old reasoning left in
  place.
* Bad, because a rule a browser cannot check rests on review.

### A design document of its own, outside the decision records

* Good, because it can hold pictures and examples.
* Bad, because it is a separate standards document, which ADR-0001 rules out: a rule is a record and
  a line in `CLAUDE.md`.
* Bad, because nothing makes a change read it.

### Each card designed on its own, approved by its mockup alone

* Good, because each card fits its own job exactly.
* Bad, because it is how the cards came to differ, and nothing stops the same faults coming back on
  the next card.

## More Information

The brief card and the make card were redesigned to these rules: the short brief card with Open and
Approve, the full screen with unchanged beats folded, the approved card that turns to the next step,
the warning before an edit reopens an approved brief, and the make card that pauses while changes
wait.

## Revisit when

* Claude's hosts give cards a pattern of their own, such as a native sheet or a confirm step, that
  does what one of the rules asks.
* A card is found that cannot follow a rule without a worse experience.
