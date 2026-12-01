---
status: "proposed"
kind: "requirement-driven"
date: 2026-12-01
decision-makers: [Geoff]
---

# ADR-0055: A piece's music is searched in Instagram's Audio API through the brand's own Instagram connection, read-only

**Requirements served:** `CNT-14`, `CNT-18`.

## Context and Problem Statement

Each piece's brief names one music track, picked with the person for the piece's mood and pacing from
music the account may use, and one the platform allows in ads when the piece may be promoted
(`CNT-14`), with a reminder about music rights (`CNT-18`). The person adds the track in Edits, because
CMOKit never posts (ADR-0028). Without a list of real tracks, the content skill can give only a kind,
a mood and search words, and it must never name a song it has not seen, since what an account may use
differs by account.

Instagram's Audio API lists "audio that has been authorized for third party use": `GET /ig_audio` with
`audio_type` (`music` or `original_sound`), the Instagram user's ID and an optional `search_query`,
trending audio when there is none. Each item has its title, artist, length, `is_ads_eligible` and a
link to hear it on Instagram. It needs a Business or Creator account with a Page, `instagram_basic`
and `instagram_content_publish` granted through Facebook Login, and is "not supported on the Instagram
API with Instagram Login". Attaching a track happens only when an app publishes the Reel. A Reel with
copyrighted music cannot be boosted, and licensed music cannot run as a partnership ad.

## Decision Drivers

* The skill names only tracks it has seen, for the brand's own account.
* A piece that may be promoted gets only tracks Meta allows in ads.
* CMOKit never posts, never stores the person's media and attaches nothing (ADR-0028).
* No new sign-in or connection for the person, and no Meta permission CMOKit does not use.

## Considered Options

* A read-only `audio_search` tool on the content server, calling the Audio API with the brand's
  Instagram connection (ADR-0045)
* The skill alone, with a kind, mood and search words and no tool
* A music catalogue of CMOKit's own, or a third-party licensed library
* The search through the ads connection (ADR-0054)

## Decision Outcome

Chosen option: "a read-only `audio_search` tool", because it lists real tracks the brand's own account
may use, with Meta's own word on ads eligibility, through the connection the brand already made.

> We will search a piece's music in Instagram's Audio API through the brand's Instagram connection, and
> return each track's title, artist, length, ads eligibility and preview link, storing and attaching
> nothing.

### Consequences

* Good, because a piece that may be promoted is given only tracks Meta allows in ads, so its boost is
  not blocked for its music later.
* Good, because the person searches a title they have heard, not a guess.
* Bad, because the brand's Instagram connection asks for `instagram_content_publish`, a permission for
  publishing that CMOKit uses only to search, which App Review may question for another brand.
* Bad, because Instagram's own apps may offer a different selection from the API's, so a listed track
  may be missing in Edits; the skill then falls back to its search words.
* Neutral, because without the connection or the permission the skill works as before, with a kind,
  a mood and search words.

### Confirmation

`packages/content/test/audio.test.ts` checks that the tool is read-only, searches with the brand's
Instagram connection, keeps only tracks allowed in ads when asked, and reads Meta's answer. Review
checks that no tool attaches audio or publishes.

## Pros and Cons of the Options

### A read-only `audio_search` tool through the brand's Instagram connection

* Good, because the connection already exists for the waitlist and for finding a post to boost.
* Good, because `is_ads_eligible` is Meta's answer, not CMOKit's reading of a licence.
* Bad, because it adds a permission to the brand's connection, which must be connected again to grant it.

### The skill alone, with a kind, mood and search words

The skill already works this way, and needs nothing from Meta.

* Good, because it needs no permission and no App Review.
* Bad, because it cannot tell which tracks are allowed in ads, which is what keeps a boost from
  being blocked, and the person still has to find a track themselves.

### A music catalogue of CMOKit's own, or a third-party licensed library

* Good, because it would not depend on Meta's selection.
* Bad, because a track from outside Instagram must be uploaded with the edit, which CMOKit does not
  handle, and its licence would be CMOKit's to check for every brand and every use, ads included.

### The search through the ads connection

* Good, because that connection already has an ads token.
* Bad, because the Audio API asks for `instagram_content_publish`, not ads permissions, outside its
  limited-release ads variant, and a brand that never connects ads would get no music.

## More Information

**Follow-on obligations.** The brand's Instagram configuration grants `instagram_content_publish`, and
the setup guide says so. The content skill uses the tool when the brand's Instagram is connected, and
offers three tracks.

**Reversal cost.** Low: one read-only tool and one permission, with nothing stored.

Related: ADR-0028 (CMOKit never posts), ADR-0045 (the brand's Instagram connection), ADR-0054 (paid
promotion). Sources: [Instagram Audio API](https://developers.facebook.com/docs/instagram-platform/content-publishing/audio-api/)
and [Content Publishing](https://developers.facebook.com/docs/instagram-platform/content-publishing/),
read 2026-12-01.

## Revisit when

* Meta refuses the Audio API to the brand's Unified Login token, or App Review refuses
  `instagram_content_publish` for an app that does not publish.
* CMOKit publishes Reels itself, when the track would be attached with `audio_configuration`.
