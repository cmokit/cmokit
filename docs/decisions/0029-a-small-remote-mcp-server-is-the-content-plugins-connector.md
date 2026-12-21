---
status: "proposed"
kind: "requirement-driven"
date: 2026-10-30
decision-makers: [maintainer]
---

# ADR-0029: A small remote MCP server at one hosted address, where every call names its brand, is the content plugin's connector, and checks tokens it does not issue

**Requirements served:** `HST-04`, `HST-05`, `HST-09`, `HST-10`, `HST-11`, `HST-21`, `HST-22`, `CNT-07`, `CNT-09`, `CNT-11`, `CNT-12`, `CNT-17`, `CNT-19`, `CNT-22`.

## Context and Problem Statement

The content skill runs in the person's own Claude (ADR-0021). Some of what content needs is beyond
what Claude's own features hold reliably: a brand context read in every conversation, with versions
(ADR-0023); signals kept with each piece across conversations (`CNT-07`, ADR-0025); a record of what
was posted (`CNT-17`); events and registrations read from an event platform with a key that must not
pass through the conversation (`CNT-11`, `HST-04`); and results read weekly per piece (`CNT-19`). The
person's Claude reaches CMOKit through an authorization the person grants by signing in (`HST-05`),
issued by CMOKit's own issuer (ADR-0018), on the web and on a phone (`CNT-22`). Nothing done for one
customer reaches another's records (`HST-10`), and self-hosters run the same server (`HST-11`). A
person with several brands works on them at the same time, one per conversation, project or channel,
never switching (`HST-22`), and a person invited to a brand uses it from their own Claude (`HST-21`).

What Claude and the MCP specification offer, from their documentation: claude.ai connects to remote
MCP servers on every plan (one custom connector on Free), added on the web or desktop and then
available on iOS and Android. It prefers Streamable HTTP, and a tool call has 240 seconds. The current
MCP specification, 2026-07-28, requires a server to publish Protected Resource Metadata naming its
authorization server, and to check that each token was issued for it. Cloudflare's `createMcpHandler`
serves MCP statelessly from a Worker, and its `McpAgent` is deprecated. Cloudflare's OAuth library,
from its 1.0 release, can run the authorization server and the resource server as separate Workers,
the shape it recommends, the resource server checking tokens over a service binding.

## Decision Drivers

* Each tool earns its place: it does something Claude's own features cannot do reliably.
* No credential or third party's personal data passes through the conversation (`HST-04`).
* Works in claude.ai on every surface, with the authorization Claude already speaks (`HST-05`).
* Stateless and scales to zero, on Cloudflare, with no model (`HST-09`).
* The person, not the model, says once which brand a conversation is about, and the server refuses
  a call it cannot place (`HST-10`, `HST-22`).
* One connection serves every brand a person has, theirs or shared with them, at once (`HST-21`,
  `HST-22`).
* The server checks tokens and issues none, so the issuer can change without it.

## Considered Options

* A remote MCP server: a stateless Worker on Streamable HTTP at one address, checking tokens from a
  separate issuer, where every call names its brand from a line in the conversation's instructions
* The same, with the MCP server also issuing its own tokens
* The same, with the brand chosen at sign-in and named in the token
* The same, with one address per brand and a connector for each
* No MCP server in v1: the skill alone, with the brand context in a Claude Project and results read
  from the event platform's own connector or a file the person uploads
* A remote MCP server with a tool for every step of the workflow, the check and link-building
  included
* The engine's local MCP server, `cmokit mcp`, extended for content

## Decision Outcome

Chosen option: "A remote MCP server: a stateless Worker on Streamable HTTP at one address, checking
tokens from a separate issuer, where every call names its brand from a line in the conversation's
instructions", because it holds exactly what Claude's own features cannot, lets one connection serve
several brands at once without the model guessing which, and leaves sign-in to the issuer.

> The content server is a Worker serving MCP over Streamable HTTP, through Cloudflare's stateless
> handler, with no session. Hosted, it runs on CMOKit's account; self-hosted, on the deployer's, from
> the same package. The content plugin declares the hosted address, `https://mcp.cmokit.ai/mcp`.
> Signing in from Claude names the person and no brand, and asks for none: one connection serves
> every brand the person is a user of, their own and those shared with them. Every brand-scoped
> tool takes a `brand` argument, the brand's name or slug, which the model takes from a line the
> person keeps in the conversation's, project's or channel's instructions, `CMOKit brand: <name>`.
> The server matches it against the person's brands, ignoring case, and refuses a brand that is not
> theirs, listing theirs. A name two of their brands share, as their own and one shared with them,
> is refused with each brand's slug, and the line for either uses its slug, so no name picks one
> silently. A call that names none is served the person's one brand when they have
> one; when they have several it is refused with their brands and the line to add, and the
> server's instructions tell the model to ask the person which rather than guess. `brands_list`
> gives each brand and its line. Every result names the brand it acted on, and the instructions tell
> the model to say which brand in every reply about one. Nothing is kept between calls, so two
> conversations on two brands never switch each other. A person with no brand is offered only the
> subscription that makes one, and then served it without signing in again (ADR-0017); a person
> activated without a checkout gets theirs at their first call (ADR-0017). The account page, CMOKit's
> own client, still chooses one brand at sign-in, since it shows one at a time (`HST-10`).
> `/customers/<slug>/mcp` serves one brand alone, for a self-hoster or a connector kept to one brand.
> A self-hoster adds theirs as a custom connector.
>
> The content server issues no token. It publishes Protected Resource Metadata naming the issuer,
> answers a call without a token by pointing at it, and accepts only tokens the issuer issued for
> the server's own audience. It reads two settings, the issuer's address and that audience, and
> checks tokens through one interface, whose adapter for CMOKit's own issuer (ADR-0018) is the
> library's resource server, run in the content server's own Worker and checking each token with the
> issuer over a service binding; no third Worker is involved. A token names a person; every call
> checks that the person is a user of the brand the path names, or, at `/mcp`, the call names.
>
> Its tools:
>
> | Tool | What only it can do |
> |---|---|
> | `brands_list` | The brands the person can work on, their own and shared with them, each with the line that keeps a conversation on it |
> | `account_status` | This customer's connections and subscription, the addresses of the person's other customers, and one-time links to connect, pay, export or close (ADR-0019) |
> | `brand_read` | The current brand context and its version (ADR-0023) |
> | `brand_change` | Proposes a change, or the restore of an earlier version, with its reason and signals, which only the person's tap on Approve on the brand card saves as a new version (`brand_approve`, ADR-0023) |
> | `brand_history` | Every version, with when, why and its signals |
> | `offers_list` | What is being sold: offers in the brand context and upcoming events read from the event platform (ADR-0032) |
> | `piece_save` | Records a piece as it is planned, drafted, rejected, edited or posted, its brief as fields, the media considered for each beat and the pick, its link to an experiment, and the numbers the person reports for it, and returns its tracked links (ADR-0031) |
> | `piece_show` | Shows a piece's brief on the brief card, where only the person's tap on Approve approves it (`piece_approve`, ADR-0049), or, once it has been approved, Approve for every change, or one change at a time |
> | `piece_edit` | Saves the person's own edit of a brief's words from Change on the brief card, which only that card calls; it waits for their Approve like any change (ADR-0049) |
> | `pieces_list` | Pieces by week, status, format, audience or experiment, with their beats and media |
> | `experiment_save` | Saves a step of an experiment's decision record, judged by the goal of the offer it is for (ADR-0056) |
> | `experiments_list` | The brand's experiments and their decision records, read before a new one is proposed (ADR-0056) |
> | `results_read` | Results per piece, format and audience for a period: conversions and revenue read from the destination through an adapter where one exists (the event platform, and a site's analytics for a page the engine serves, ADR-0036), with the conversions, revenue and attention the person reported, and the experiments due for analysis; never a guest's personal data |
>
> The server's instructions tell the model to name the conversation's brand in every call and ask
> when it is unclear, to read the brand context before writing, never to accept a credential in the
> conversation, and, if the content skill is not loaded, how to turn it on.

### Consequences

* Good, because the server holds only state and keys, so it runs no model and costs storage and
  requests.
* Good, because guests' names and emails stay between the event platform and CMOKit; the model sees
  counts.
* Good, because a call can never act on a brand the person is not a user of, whatever the model
  says, and a call that names no brand is asked about rather than placed on a guess.
* Good, because a person works on several brands at once, one per conversation, and an invited
  person uses a shared brand from their own Claude, with one connector each.
* Bad, because the model names the brand on every call, so a conversation that names the wrong
  brand in its instructions acts on that brand; every reply says which brand, so it shows at once.
* Bad, because a conversation whose instructions name no brand is asked which on its first call
  when the person has more than one.
* Bad, because a person on the Free plan who already has a custom connector cannot add CMOKit's.
* Neutral, because tools are named for the job, so another chat client that speaks MCP can use them.

### Confirmation

Tests drive each tool over Streamable HTTP with tokens for people of different customers and assert
refusal at another customer's address, refusal of a token issued for another audience, that one
connection alternates between two brands call by call, that a brand not the person's is refused, that
a call naming none is asked about when the person has several, that a name two brands share is
refused and each is reached by its slug, that an invited person reads and
changes the shared brand and reaches no other, that a sign-in from Claude names no brand, that no
tool's input accepts a credential, and that no result carries a guest's email or name. The connector
directory's requirement that each tool carry a `title` and a read-only or destructive hint is checked
in the tests too.

## Pros and Cons of the Options

### A remote MCP server: a stateless Worker on Streamable HTTP at one address, checking tokens from a separate issuer, where every call names its brand from a line in the conversation's instructions

* Good, because it meets every driver.
* Bad, because each conversation keeps a line naming its brand, which the person adds once.

### The same, with the MCP server also issuing its own tokens

* Good, because there is one Worker instead of two.
* Bad, because sign-in and content become one deployment, so changing the issuer changes the content
  server, and any later server of CMOKit's would need a sign-in of its own.

### The same, with the brand chosen at sign-in and named in the token

* Good, because the model never names a brand.
* Bad, because a connection serves one brand at a time, so working on two brands means signing in
  again to switch, and switching in one conversation switches every other (`HST-22`).

### The same, with one address per brand and a connector for each

* Good, because each connector's address names its brand.
* Bad, because a person adds a connector per brand, a project or channel has no setting for which
  connector it uses, and the Free plan allows one custom connector.

### No MCP server in v1: the skill alone, with the brand context in a Claude Project and results read from the event platform's own connector or a file the person uploads

* Good, because nothing is hosted, so it ships soonest and costs nothing, and a tracked link is only
  a URL with parameters the skill can write.
* Bad, because the person copies every approved brand context change into the project by hand, and
  nothing keeps its versions or the signals behind them (`CNT-09`).
* Bad, because registrations reach the model with guests' names and emails, and counting them per
  piece is left to the model.

### A remote MCP server with a tool for every step of the workflow, the check and link-building included

* Good, because every step would be visible in the server's logs.
* Bad, because planning, writing and checking are model work, which the server cannot do without
  inference (`HST-09`); as tools they would only pass text through.

### The engine's local MCP server, `cmokit mcp`, extended for content

* Good, because the server already exists.
* Bad, because a local server is ignored in claude.ai's chat, and it reads keys from a shell the
  person does not have.

## More Information

Sources: Anthropic's [custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp),
[connectors on mobile](https://support.claude.com/en/articles/11176164-use-connectors-to-extend-claude-s-capabilities),
[building connectors](https://claude.com/docs/connectors/building) and
[directory submission](https://claude.com/docs/connectors/building/submission), read on 2026-10-30;
the MCP specification's [authorization, 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)
and [changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog); Cloudflare's
[remote MCP server guide](https://developers.cloudflare.com/agents/model-context-protocol/guides/remote-mcp-server/),
[McpAgent](https://developers.cloudflare.com/agents/model-context-protocol/apis/agent-api/) and
[workers-oauth-provider 1.0](https://developers.cloudflare.com/changelog/post/2026-10-01-workers-oauth-provider-1x/),
with the library's [README](https://github.com/cloudflare/workers-oauth-provider) and
[storage schema](https://github.com/cloudflare/workers-oauth-provider/blob/main/storage-schema.md).
The MCP authorization page, the Cloudflare pages and the library's README and storage schema were
read directly on 2026-11-06; the MCP changelog was not read again, and stands as read through a
search extract on 2026-10-30. The library's access tokens are not JWTs: each is
`{userId}:{grantId}:{random-secret}`, kept only as a hash in the issuer's store, so another resource
server checks one only by asking the issuer, and the adapter for an issuer other than CMOKit's own is
written when one is wanted. Which MCP protocol
versions claude.ai sends was not found. No setting of a Claude project or conversation that a
connector can read was found, so the brand rides in the instructions as a line the model reads.

**Follow-on obligations.** A package for the content server, which CLAUDE.md's list of packages does
not yet name; the server's entries in the deployment reference; a listing in Anthropic's connector
directory, if wanted, with its privacy policy and test account.

**Reversal cost.** Moderate: the tools are an interface the skill depends on, so changing them changes
the skill in step.

## Revisit when

* Claude documents a store a skill can read and write in any conversation, so some tools can go.
* A tool goes unused across customers for a quarter.
* Claude offers a per-project or per-conversation setting a connector can read, so the brand need
  not be a line in the instructions.
