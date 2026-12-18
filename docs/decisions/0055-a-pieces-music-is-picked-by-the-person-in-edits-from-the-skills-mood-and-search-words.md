---
status: "proposed"
kind: "requirement-driven"
date: 2026-12-05
decision-makers: [maintainer]
---

# ADR-0055: A piece's music is picked by the person in Edits, from the skill's mood and search words

**Requirements served:** `CNT-14`, `CNT-18`.

## Context and Problem Statement

Each piece's brief names its music, picked for the piece's mood and pacing from music the account may
use, and one the platform allows in ads when the piece may be promoted (`CNT-14`), with a reminder
about music rights (`CNT-18`). The person adds the track in Edits or Instagram, because a Reel CMOKit posts carries no
track from Instagram's library (ADR-0028). What an account may use differs by account, so the content skill must never name a song
it has not seen.

Instagram's Audio API lists "audio that has been authorized for third party use": `GET /ig_audio` with
`audio_type`, the Instagram user's ID and an optional `search_query`. Each item has its title, artist,
length, `is_ads_eligible` and a link to hear it. Meta's page says it needs "a valid User access token"
from Facebook Login, with `instagram_basic` and `instagram_content_publish`, and that it is "not
supported on the Instagram API with Instagram Login". The brand's Instagram connection holds its
portfolio's system-user token from Unified Login (ADR-0045), and so does the ads connection
(ADR-0054). On 2026-12-05 Meta refused `/ig_audio` to the brand's connection with code 100, subcode 33
(an unsupported request or missing permissions).

## Decision Drivers

* The skill names only tracks it has seen, for the brand's own account.
* No new sign-in or connection for the person, and no Meta permission CMOKit does not use.
* CMOKit picks no track and attaches none; a Reel it posts goes up as made (ADR-0028).
* A piece that may be promoted is not blocked for its music when it is boosted.

## Considered Options

* The skill alone, with a kind, mood and search words and no tool
* A read-only `audio_search` tool calling the Audio API with the brand's Instagram connection
* A read-only `audio_search` tool with a personal Facebook login for the person
* A music catalogue of CMOKit's own, or a third-party licensed library

## Decision Outcome

Chosen option: "the skill alone, with a kind, mood and search words and no tool", because Meta
refuses the Audio API to the token the brand's connection holds, and the only token it accepts would
cost the person a second sign-in.

> We will give each piece's music as its kind, mood, tempo and search words, and the person will pick
> the track in Edits. The track is optional: a quiet bed at about 10 to 20 percent under the voice, or
> none when the voice carries the piece, and the make card's track step has a Skip. CMOKit will not
> search, store or attach music.

### Consequences

* Good, because it needs no permission, no App Review and no sign-in beyond the brand's connections.
* Good, because the person hears each track in Edits before picking it, in the selection their own
  account has.
* Bad, because CMOKit cannot say which tracks Meta allows in ads. The skill reminds the person, for a
  piece that may be promoted, to pick music allowed in ads, and the boost's own check (ADR-0054)
  reports Meta's refusal of a Reel for its music before anything is spent.
* Neutral, because music asks nothing more of the brand's Instagram connection; posting asks for
  `instagram_content_publish` (ADR-0028).

### Confirmation

`packages/content/test/server.test.ts` lists the content server's tools, and none searches music.
Review checks that the content skill names no track it has not seen and that no tool attaches audio
or publishes.

## Pros and Cons of the Options

### The skill alone, with a kind, mood and search words

* Good, because it needs nothing from Meta.
* Bad, because the person finds the track themselves and the skill cannot check ads eligibility.

### A read-only `audio_search` tool through the brand's Instagram connection

Built on 2026-12-01, and removed on 2026-12-05.

* Good, because it would list real tracks with Meta's own `is_ads_eligible`.
* Bad, because Meta refuses it to the brand's system-user token (code 100, subcode 33), and its page
  asks for a User access token.

### A read-only `audio_search` tool with a personal Facebook login

* Good, because a User access token from Facebook Login is what Meta's page asks for.
* Bad, because the person signs in a second time, the token expires about every 60 days, and App
  Review would be needed before any other brand could use it.

### A music catalogue of CMOKit's own, or a third-party licensed library

* Good, because it would not depend on Meta's selection.
* Bad, because a track from outside Instagram must be uploaded with the edit, which CMOKit does not
  handle, and its licence would be CMOKit's to check for every brand and every use, ads included.

## More Information

**Follow-on obligations.** The content skill gives a kind, mood, tempo and two or three search words,
never a track name it has not seen, and reminds the person about ads for a piece that may be promoted.

**Reversal cost.** Low: a search tool can be added back if Meta accepts a token CMOKit already holds.

Related: ADR-0028 (how a piece is posted), ADR-0045 (the brand's Instagram connection), ADR-0054 (paid
promotion). Sources: [Instagram Audio API](https://developers.facebook.com/docs/instagram-platform/content-publishing/audio-api/),
read 2026-12-01 and 2026-12-05.

## Revisit when

* Meta accepts a system-user or Instagram Login token for the Audio API.
* CMOKit publishes Reels itself, when the track would be attached with `audio_configuration`.
