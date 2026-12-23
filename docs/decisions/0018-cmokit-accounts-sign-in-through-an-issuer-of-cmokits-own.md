---
status: "proposed"
kind: "requirement-driven"
date: 2026-10-30
decision-makers: [maintainer]
---

# ADR-0018: CMOKit accounts sign in through an issuer of CMOKit's own, with an email code, Google, GitHub or Meta, and no password

**Requirements served:** `HST-02`, `HST-05`, `HST-10`, `HST-11`, `NFR-06`, `CUS-01`, `PRD-01`, `CNT-27`.

## Context and Problem Statement

The hosted offering needs accounts of CMOKit's own, signed in with an email address, Google, GitHub
or Meta, where signing in grants nothing beyond identity (`HST-02`). The `PRD-` and `CUS-`
requirements describe a product's identity, and in the hosted offering CMOKit is that product: a
person signs in by a standard protocol and an MCP client acting for them is authorized by OAuth
(`PRD-01`), a customer is who pays and has one or more users, and a person may be a user of several
customers (`CUS-01`). So nothing there conflicts; CMOKit's accounts take the role `PRD-01` gives a
product's identity provider. The person's Claude reaches CMOKit through an authorization the person
grants by signing in (`HST-05`). Something has to issue that authorization, and every part of CMOKit
runs on Cloudflare and scales to zero (`NFR-06`, ADR-0003).

What each provider offers, from its own documentation:

| | Google | GitHub | Meta |
|---|---|---|---|
| Protocol for sign-in | OpenID Connect | OAuth 2.0, or a GitHub App's user access token | Facebook Login, OAuth 2.0; on the web the documented flow returns a code or token, not an ID token |
| Identity scopes | `openid`, `email`, `profile` | `read:user`, `user:email` | `public_profile`, `email` |
| Review needed for those scopes | None for non-sensitive scopes | None | None: "automatically granted to all apps using Facebook Login"; people without a role on the app can grant them only at Advanced Access |

Meta offers no sign-in for personal Instagram accounts: its Instagram APIs serve professional
accounts, and Instagram Login grants business scopes. Posting to Instagram needs
`instagram_business_content_publish` or `instagram_content_publish`, which people without a role on
the app can grant only at Advanced Access, so a sign-in that asks for `public_profile` and `email`
grants no posting.

Claude registers with an authorization server by a Client ID Metadata Document that Anthropic hosts,
when the server advertises support for one, and otherwise by dynamic client registration, which the
MCP specification of 2026-07-28 deprecates. Its redirect is `https://claude.ai/api/mcp/auth_callback`,
and it requires PKCE with S256. Better Auth is a TypeScript library for accounts and sign-in that runs
inside a Worker, on D1: people with several ways in, sign-in sessions, email codes and social
providers, and, through its `@better-auth/oauth-provider` and `@better-auth/cimd` plugins, an OAuth
2.1 authorization server that supports Client ID Metadata Documents. Keycloak, Ory, Zitadel,
Authentik, Logto and SuperTokens are each a separate server with a database of its own.

CFOKit, a separate product, chose Keycloak behind a written contract: a complete identity provider,
with passwords, second factors and passkeys, which CMOKit would not have to write. CFOKit runs it as
one instance that is always on, with a database of its own, because "a sign-in that waits for a JVM
to start is a sign-in that times out".

## Decision Drivers

* Sign-in identifies the person and grants nothing else (`HST-02`).
* Scales to zero, on Cloudflare alone (`NFR-06`).
* CMOKit keeps no password.
* No dependency on another product's identity provider.
* Claude registers by its published identity, and a coding agent that cannot still registers (`CNT-27`).
* A self-hoster runs the same issuer with OAuth clients of their own (`HST-11`).

## Considered Options

* An issuer Worker of CMOKit's own, on Better Auth, offering an email code, Google, GitHub and
  Facebook Login
* Cloudflare's OAuth library, with accounts and ways in of CMOKit's own
* Keycloak, run as CFOKit runs it, or another identity server such as Ory, Zitadel, Authentik, Logto
  or SuperTokens
* Sharing CFOKit's issuer
* A bought identity service, such as Clerk, Auth0, WorkOS or Stytch
* Passwords, as well as or instead of email codes
* Magic links in place of email codes
* Instagram Login for creators
* Google, GitHub and Meta only, with no email

## Decision Outcome

Chosen option: "An issuer Worker of CMOKit's own, on Better Auth, offering an email code, Google,
GitHub and Facebook Login", because it is the only option that scales to zero on Cloudflare, stores
no password, and leaves accounts, ways in, codes, sessions and the protocol to a maintained library.

> CMOKit's issuer is a Worker of its own, built on Better Auth, and the only part of
> CMOKit that issues tokens; every other part only checks them (ADR-0029). Its sign-in page offers
> four ways in, asking for nothing beyond identity:
>
> * **Google**, by OpenID Connect, asking for `openid`, `email` and `profile`.
> * **GitHub**, by OAuth, asking for `read:user` and `user:email`.
> * **Meta**, by Facebook Login, asking for `public_profile` and `email`.
> * **Email**: the person enters an address and is sent a six-digit code through the messaging
>   interface's sending service (ADR-0015), with a sending key of the issuer's own. The code is
>   transactional mail: it belongs to no unsubscribe group, so unsubscribing from a lead's sequence
>   never stops a sign-in. The code expires after ten minutes and allows five attempts, and sending
>   is limited per address and per network. The page says the same whether or
>   not the address has an account.
>
> CMOKit keeps no password. An account is a person, found by the sign-in identity they used: a
> provider and its stable subject id, or an email address proven by code. An account has no email
> address or several, each proven, and one of them primary (ADR-0082). Signing in with Google or
> GitHub at an address the provider says is verified reaches the account that already proved that
> address, and adds the provider to it; Facebook's and
> Instagram's addresses are never taken as verified, so they join no account by themselves. Otherwise
> a signed-in person adds another way in themselves, on the account page, and from then on it signs
> them in to that same account. Adding a way in finishes only in the browser that asked: the account
> page keeps the one-time link that names the person in a cookie of its own, the sign-in it starts
> carries no link, and the issuer sends the way in just used back to the account page's callback,
> which joins the two only when the state shows it is that same browser. A sign-in opened from an
> address sent to someone else so joins nothing. A sign-in that just made an account asks the person, before anything
> else, whether they are new to CMOKit; one who already uses it signs in the way they did before, and
> the new account joins that one. A person whose new sign-in made an account nobody activated can also
> join it, from that account's page, to the account they already use, by signing in with one of its ways in.
> Either way, of the two accounts, the one with no brands gives up its ways in and its addresses to
> the other, and is deleted; a person who joined at sign-in or from the new account's page goes on
> signed in to the account they already use. Two accounts that both have brands are not joined. A
> proven email address lets them back in when a provider fails them. The first sign-in creates the account, which becomes
> a user of a customer at that customer's first checkout (ADR-0017), by invitation, or, for a person
> activated without a checkout, at their first call (ADR-0017). Activation is decided by an email
> address the person proved; a provider's address counts only when the provider says it is verified.
>
> The issuer registers Claude by its Client ID Metadata Document. A client that cannot register that
> way, such as a coding agent reading the brand context, registers dynamically. Either way, it accepts
> a client only if every redirect it names is Claude's callback over https, or a loopback address over
> http (`127.0.0.1`, `[::1]` or `localhost`, on any port, since Claude Code's callback is
> `http://localhost:PORT/callback`). It requires PKCE with S256, and names itself in every
> authorization response. A token for Claude names the person and no customer: every call names the
> brand it acts on, so one connection serves all of the person's brands (ADR-0029). Only the account
> page, CMOKit's own client, picks a customer at sign-in, since it shows one at a time: a person with
> one customer is signed in to it, a person with several chooses one, and a person with none is
> signed in to no customer (ADR-0041, `HST-10`). A person with no customer is offered only the
> subscription that makes one (ADR-0017). Passkeys and second factors of CMOKit's own are not built.

A person signing in and connecting their Claude to the content server:

```mermaid
sequenceDiagram
  autonumber
  actor U as Person
  participant C as Person's Claude
  participant S as Content server
  participant I as Issuer
  participant X as Google, GitHub, Meta or email code
  participant K as D1, through Better Auth

  U->>C: add the cmokit plugin, then connect its connector (ADR-0034)
  C->>S: /mcp, no token
  S-->>C: 401, Protected Resource Metadata names the issuer (ADR-0029)
  C->>I: register by Client ID Metadata Document
  C->>I: authorize, PKCE S256
  I-->>U: sign-in page
  U->>X: sign in
  X-->>I: identity, proven email
  I->>K: person and way in, first time only
  I->>K: consent and token, hashed (ADR-0035)
  I-->>C: token naming the person
  C->>S: MCP call with the token
  S->>I: check the token, audience (ADR-0029)
  Note over S: and that the person is a user of the brand the call names
  S-->>C: tools
```

### Consequences

* Good, because sign-in costs nothing while nobody signs in: no Java server and no database server,
  only D1 (ADR-0035).
* Good, because no password is stored, reset or open to credential stuffing.
* Good, because Claude registers by its published identity, and dynamic registration remains only
  for the clients that need it, behind the same limit on redirects.
* Bad, because CMOKit still owns security-critical code: the sign-in pages, the limits on sending
  codes and on redirects, and adding a way in. Better Auth owns the codes, the provider callbacks,
  sessions, linking and the protocol. It is tested against a written list of attacks: guessing codes,
  flooding an inbox, finding out who has an account, forging a sign-in, redirecting it elsewhere, and
  taking over an account by linking, including by sending someone the address of a sign-in that adds
  a way in.
* Bad, because an email code is as safe as the person's mailbox, and CMOKit offers no second factor
  of its own; Google, GitHub and Meta offer theirs.
* Bad, because a sign-in at an address a provider verifies joins the account that proved it, so the
  account is as safe as the weaker of the two mailboxes.
* Neutral, because a self-hoster registers OAuth clients at each provider they want, and needs a
  sending key for email codes.

### Confirmation

Tests sign in through stand-ins for each provider and for the messaging interface, and assert: the
scopes asked for are exactly those above; a code expires, locks after five attempts, and is limited
per address and network, and is sent outside every unsubscribe group; the page answers alike for
known and unknown addresses; Google at an address a code proved reaches the same account; joining
two accounts keeps the addresses of both (ADR-0082); a new sign-in joined to an account with brands
moves to it and goes on as that account, and two accounts with brands are not joined; and a client naming any other
redirect is refused.

## Pros and Cons of the Options

### An issuer Worker of CMOKit's own, on Better Auth, offering an email code, Google, GitHub and Facebook Login

* Good, because it meets every driver.
* Bad, because the sign-in pages are CMOKit's to keep secure.

### Cloudflare's OAuth library, with accounts and ways in of CMOKit's own

* Good, because the library is Cloudflare's own and was built for Workers.
* Bad, because it is only the protocol: accounts, linking ways in, email codes and sessions were
  CMOKit's own code, which a maintained library already does.
* Bad, because its tokens are in Workers KV, where a revocation can take a minute to reach every
  location.

### Keycloak, run as CFOKit runs it, or another identity server such as Ory, Zitadel, Authentik, Logto or SuperTokens

* Good, because it is a complete identity provider: passwords, resets, second factors, passkeys,
  social sign-in and an admin console, none of them written by CMOKit.
* Bad, because it is a Java server needing a relational database, and Workers run neither, so it
  breaks the rules that CMOKit runs on Cloudflare alone and scales to zero (`NFR-06`).
* Bad, because CFOKit's own record finds it supports dynamic registration but not Client ID
  Metadata Documents.

### Sharing CFOKit's issuer

* Good, because a person would have one account across both products, and CMOKit would build nothing.
* Bad, because the two products become one system: an outage, a release or a configuration change
  in one reaches the other's customers.
* Bad, because it brings every drawback of Keycloak above with it.

### A bought identity service, such as Clerk, Auth0, WorkOS or Stytch

* Good, because providers, codes, sessions, linking and recovery are built.
* Bad, because a vendor sits between CMOKit and every customer's sign-in, and every self-hoster needs
  an account there too (`HST-11`).

### Passwords, as well as or instead of email codes

* Good, because everyone knows how they work.
* Bad, because storing, verifying and resetting passwords is the most attacked part of sign-in, and
  an email code reaches the same people without it.

### Magic links in place of email codes

* Good, because one tap signs the person in.
* Bad, because a link opens in whatever browser the mail app chooses, often not the one holding
  Claude's sign-in, which breaks connecting Claude on a phone.

### Instagram Login for creators

* Good, because it is the account most creators already use every day.
* Bad, because it serves only professional accounts and grants business permissions beyond identity,
  which breaks the rule that sign-in grants nothing else.

### Google, GitHub and Meta only, with no email

* Good, because it is the least to build.
* Bad, because it leaves out people on Microsoft 365 or Outlook, and people who will not use these
  accounts for work, and gives no way back in to someone who loses their only provider.

## More Information

Sources: Meta's [Facebook Login for the web](https://developers.facebook.com/docs/facebook-login/web),
[manual login flow](https://developers.facebook.com/docs/facebook-login/guides/advanced/manual-flow/),
[login review](https://developers.facebook.com/docs/facebook-login/review),
[business verification](https://developers.facebook.com/docs/development/release/business-verification),
[access levels](https://developers.facebook.com/docs/graph-api/overview/access-levels/),
[Instagram Platform overview](https://developers.facebook.com/docs/instagram-platform/overview/) and
[content publishing](https://developers.facebook.com/docs/instagram-platform/content-publishing/);
Google's [OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect),
[sensitive scope verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification) and
[verification requirements](https://support.google.com/cloud/answer/13463073); GitHub's
[OAuth scopes](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps);
Claude Code's [MCP documentation](https://code.claude.com/docs/en/mcp);
the source of Better Auth 1.7.28 and its `@better-auth/oauth-provider` and `@better-auth/cimd`
plugins, as installed;
the MCP specification's [client registration, 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration).
Meta's, Google's, GitHub's and Claude Code's pages were read directly on 2026-11-06, and Better
Auth's source on 2026-11-27. The MCP specification was read through search extracts on 2026-10-30. Anthropic's [connector authentication](https://claude.com/docs/connectors/building/authentication)
was read directly. CFOKit's records on its [identity provider](https://github.com/cfokit/cfokit/blob/main/docs/decisions/0019-identity-provider-conformance-contract.md),
its [production deployment](https://github.com/cfokit/cfokit/blob/main/docs/decisions/0060-production-is-one-gcp-project-deployed-on-merge.md)
and its [redirect restriction](https://github.com/cfokit/cfokit/blob/main/docs/decisions/0064-a-registered-client-redirects-only-to-a-known-host.md)
were read in that repository. Meta's pages do not settle whether an app that asks only for
`public_profile` and `email` needs Business Verification. Its access levels page says "Business
Verification is required to get Advanced Access", which people without a role on the app need, and
also that "All newly created Consumer apps are automatically approved for Advanced Access for the
email and public_profile permissions", without saying whether that approval needs verification.

ADR-0048 adds Instagram, through a Unified Login configuration, for creators, and narrows this
record's rule that sign-in grants nothing beyond identity for that way in alone.

**Reversal cost.** Moderate. The content server only checks tokens, so another issuer replaces this
one without changing it (ADR-0029); accounts and their sign-in identities would move.

## Revisit when

* People ask for passkeys or a second factor on CMOKit's own sign-in.
* Email codes are abused, by flooding inboxes or guessing, beyond what the limits stop.
* Meta requires Business Verification or review for Facebook Login with identity scopes alone.
* Anthropic offers a sign-in a third party can use, so a person's Claude account could be their
  CMOKit account.
* Every client CMOKit serves registers by a Client ID Metadata Document, so dynamic registration can
  go.
