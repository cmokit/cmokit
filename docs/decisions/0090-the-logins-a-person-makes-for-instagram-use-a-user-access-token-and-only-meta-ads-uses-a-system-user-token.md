---
status: "proposed"
kind: "requirement-driven"
date: 2026-12-23
decision-makers: [maintainer]
---

# ADR-0090: The logins a person makes for Instagram use a user access token, and only Meta ads uses a system-user token

**Requirements served:** `HST-02`, `HST-03`, `HST-20`, `CNT-22`.

## Context and Problem Statement

CMOKit asks Meta for an Instagram account in two places: signing in with Instagram (ADR-0048) and a
brand connecting its Instagram (ADR-0045). Both go through Facebook Login for Business under Unified
Login, since Meta offers new apps no other way. Each configuration of that login says what kind of
token Meta issues. Both were made for a system user's token, which does not expire and comes with the
business portfolio's assets.

Meta's documentation for Facebook Login for Business says a system user's token is not supported on
mobile devices. On a phone, Meta's login never comes back to CMOKit: the sign-in log shows the
person sent to Meta and no callback after. The person CMOKit is for uses it from a phone, in the Claude mobile app (`CNT-22`).
A configuration made for a user's token works on a phone, takes the person's permissions and no
assets, and its token expires: a short-lived one in about an hour, a long-lived one in about 60 days.

## Decision Drivers

- Signing in with Instagram and connecting a brand's Instagram both work on a phone.
- A brand stays connected without the person doing anything while they use CMOKit.
- No new service or credential, and nothing a person types beyond Meta's own screens.
- Meta ads keeps the token ADR-0054 gives it, which a phone cannot make.

## Considered Options

- A user access token for sign-in and for the brand's Instagram, traded for a long-lived one and
  renewed on use; a system user's token for Meta ads alone
- System users' tokens for all three, with a phone sent to a computer
- Instagram Login in place of Unified Login

## Decision Outcome

Chosen option: "A user access token for sign-in and for the brand's Instagram, traded for a
long-lived one and renewed on use", because it is the token Meta supports on a phone and the one
Meta's documentation names for an app acting for the person who logged in.

> Sign-in uses a configuration of its own with a user access token and `instagram_basic`,
> `pages_show_list` and `business_management`. The issuer reads the Pages the person shared, with the
> Instagram professional account linked to each, and takes the first such account as the person's,
> by its ID and handle. It keeps no token.
>
> Connecting a brand's Instagram uses a configuration with a user access token and the Instagram and
> Page permissions the content server uses, and none of Meta ads'. The content server trades the
> code's short-lived token for a long-lived one, and keeps the first Instagram account linked to a Page
> the person shared, with the long-lived token and that Page's token sealed with the brand's other
> credentials. A long-lived Page token from it does not expire.
>
> The content server notes when it got the brand's token. On the first use once that is 30 days old, it
> trades the token for a new long-lived one, keeps the new one and its time, and uses it. If Meta
> refuses the trade, it uses the token it has and tries again on the next use. A token that has
> expired is refused by Meta as any other, and the brand is asked to connect again.
>
> Disconnecting asks Meta to revoke that one token, as ADR-0045 has it. CMOKit never revokes the
> person's whole grant to the app (`DELETE /me/permissions`), since that would also end the
> Instagram connections they made for their other brands.
>
> Meta ads keeps a system user's token, from a computer, as ADR-0054 has it.

### Consequences

- Good, because signing in with Instagram and connecting it work on a phone.
- Good, because a brand that uses CMOKit at least once a month stays connected.
- Good, because the person shares Pages and accounts on Meta's own screens, with no business
  portfolio needed for sign-in.
- Bad, because a brand left unused past the token's 60 days is asked to connect again.
- Bad, because the Instagram account has to be linked to a Facebook Page the person shares.
- Bad, because Meta documents revoking one token for a system user's token and not for a user's. Where
  Meta refuses, the token is forgotten here all the same and lapses within its 60 days.
- Neutral, because a brand connected before this holds a system user's token, which does not
  expire, and is not renewed.

### Confirmation

`packages/issuer/test/providers.test.ts`: the account is the first linked to a Page shared, by its ID
and lower-case handle, and none is found when no Page has one. `packages/issuer/test/worker.test.ts`:
sign-in with Instagram reads the Pages shared. `packages/content/test/instagram.test.ts`: connecting
trades the code for a long-lived token and keeps the account linked to a Page, and a login that shares
no such Page connects nothing. `packages/content/test/instagram-token.test.ts`: the token is renewed
on its first use once it is due, not before, Meta refusing leaves it as it was, and disconnecting
forgets its time.

## Pros and Cons of the Options

### A user access token for sign-in and the brand's Instagram, renewed on use; a system user's token for Meta ads alone

- Good, because it works on a phone.
- Good, because it needs nothing new from the person.
- Bad, because the token has to be renewed, and lapses if CMOKit is not used for 60 days.

### System users' tokens for all three, with a phone sent to a computer

- Good, because a token never expires.
- Bad, because the person CMOKit is for uses it from a phone, and could not sign in from one.

### Instagram Login in place of Unified Login

- Good, because it asks for no Facebook login.
- Bad, because Meta does not offer it to CMOKit's app.

## Revisit when

- Meta supports a system user's token on mobile devices.
- Meta offers Instagram Login to CMOKit's app.
- Meta documents whether a long-lived user token traded again lasts longer than the first.
