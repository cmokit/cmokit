---
status: "proposed"
kind: "requirement-driven"
date: 2026-12-10
decision-makers: [maintainer]
---

# ADR-0062: A brand's Instagram messages are read live through its linked Page, and a reply is sent only by a tap on the messages card

**Requirements served:** `CNT-16`, `CNT-34`, `CNT-41`.

## Context and Problem Statement

People write to a brand on Instagram: to ask about an event, a price or a time. A brand that answers
them quickly turns more of them into customers, and the person running the brand wants Claude to read
those messages and draft each answer in the brand's voice (`CNT-41`). A direct message speaks for the
brand to one person, so nothing may go out that the person did not approve, and nothing may be sent
automatically (`CNT-16`); the approval is a tap on a card, as every decision CMOKit records is
(`CNT-34`).

Meta reads and sends an Instagram professional account's messages through the Facebook Page the
account is linked to, with that Page's token and the `instagram_manage_messages` permission: its
Conversations API lists the account's conversations, each with its 20 latest messages, and its Send
API sends a text reply of at most 1,000 characters to the person, by the ID Instagram gives them, only
within 24 hours of their last message. The brand also has to turn on Allow access to messages in
Instagram's own settings before any tool can read them. Until the app is published and reviewed, Meta
answers only for people with a role on the app.

## Decision Drivers

* Nothing is sent that the person did not approve by a tap, and nothing on a schedule or by Claude
  alone.
* A reply answers what the person last saw: one who wrote again since is read first.
* CMOKit keeps as little of other people's words as it can: their messages are Meta's to keep.
* Messages come with the brand's one Instagram connection, not a second one: connecting Instagram turns
  them on, and the setup card guides the one switch Instagram asks for on the same row.
* It works before the Meta app is published, for the accounts that have a role on it.

## Considered Options

* Read the conversations live from Meta through the linked Page each time, keep only the drafted
  replies, and send by a tool only the messages card can call
* Keep a copy of every message, filled by Meta's webhook
* Let Claude send a reply once the person says so in the chat
* Leave messages in Instagram, and have Claude draft replies for the person to paste

## Decision Outcome

Chosen option: "Read the conversations live from Meta through the linked Page", because it sends
nothing without a tap, keeps no one's messages, and needs no published app.

> The Meta app's Instagram login configuration (ADR-0045) also asks for `instagram_manage_messages`,
> `pages_manage_metadata`, `pages_show_list` and `business_management`, and connecting reads the Pages
> the portfolio shared with their tokens; CMOKit keeps the Page linked to the brand's account, with its
> token sealed. Messages are on
> while that Page is kept and Meta answers a read of its conversations. They are not a connection of
> their own: `account_status` gives Instagram's connection a `messages` state, and the setup card shows it
> on Instagram's one row. On, the row reads "@handle, posts and messages". A connection made before the
> Page was kept reads "Reconnect to add messages." with a Reconnect Instagram button, which opens
> Instagram's page on the account page, where one sign-in with Meta again adds them. With the Page kept
> but the read refused, the row shows "One switch for messages": Instagram's own Allow access to
> messages switch, which no API turns on, and a Check again button that reads the status anew. Before
> Instagram is connected, its row says it posts, reads results, and answers messages.
> `messages_read` reads the brand's 25 latest conversations live, each with its latest messages, and
> answers them oldest message first with a state: new while the person's last message waits within
> its 24 hours, replied when the brand wrote last, closed once the 24 hours have passed, with when they
> close and the ID of the message a reply answers. `messages_show` keeps Claude's drafted replies, each
> by its conversation and the message it answers, and opens the messages card, which lists the replies
> ready for review and steps through them one at a time: their messages, the reply, the time left, Edit,
> Send and Skip for now. Edit saves the person's own words as the reply. A reply whose conversation the
> person wrote in again, or the brand answered, is stale and shows why. Send calls `message_send`,
> which only the card sees: it reads the conversation again, refuses when the brand already answered,
> the person wrote again since or the 24 hours have passed, sends the text through the Page, and forgets
> the draft. A closed conversation shows the reply to copy and a button that opens it in Instagram.
> CMOKit keeps no message: only each draft, until it is sent or Instagram is disconnected.

### Consequences

* Good, because every message that goes out was read and sent by the person's own tap.
* Good, because CMOKit holds no one's messages, so there is nothing of theirs to secure, back up or
  erase beyond a draft.
* Good, because it works now, for the accounts with a role on the app, with nothing published.
* Bad, because each read is a call to Meta, and the inbox shows only what Meta answers: the 25 latest
  conversations, 20 messages each.
* Bad, because nothing tells the brand a new message came in until someone asks Claude: that waits on
  Meta's webhook, which needs a published app.
* Bad, because each brand connected before this connects Instagram once more to share its Page.
* Neutral, because a message with no text, such as a photo or a sticker, shows as one to open in
  Instagram.

### Confirmation

`packages/content/test/messages.test.ts`: the Instagram client keeps the Page linked to the account,
reads its conversations and sends a reply through it; the inbox's states and times; a draft kept,
refused or gone stale; Send sending once through the Page and refusing a stale draft, an answered
conversation and a closed window; Instagram's one setup row with its messages on, to reconnect, or waiting on Instagram's switch; and the card's
view of what is ready. `packages/content/test/server.test.ts`: `message_send` is seen by the card alone.

## Pros and Cons of the Options

### Read the conversations live from Meta through the linked Page

* Good, because it meets every driver.
* Bad, because the brand hears of a new message only when it asks.

### Keep a copy of every message, filled by Meta's webhook

Attractive because the inbox would open at once and could say when something new came in.

* Good, because reads would not wait on Meta.
* Bad, because CMOKit would keep other people's words, with all that keeping them asks, and would have
  to honor each message's unsending.
* Bad, because Meta sends webhooks only to a published app, so it could not run today.

### Let Claude send a reply once the person says so in the chat

* Good, because it needs no card.
* Bad, because a word in a conversation is easy to misread and leaves no record of which text was
  approved; a tap on the reply itself is the approval `CNT-34` asks for.

### Leave messages in Instagram, and have Claude draft replies for the person to paste

* Good, because CMOKit would need no permission to message.
* Bad, because Claude could not read what it answers, and the person copies each reply by hand: the
  work this is meant to take away.

## More Information

**Follow-on obligations.** Meta's App Review for `instagram_manage_messages` before anyone without a
role on the app can use it; the webhook that marks new messages once the app is published; a send
outside the 24 hours stays out until Meta's human agent tag is reviewed.

**Reversal cost.** Low: removing the three tools, the card and the Page leaves the Instagram connection
as it was.

Sources: Meta's Conversations API (updated Feb 11, 2026), Send API and Instagram Messaging Webhooks
(updated Apr 1, 2026) documentation.

Related: ADR-0045 (the Instagram connection), ADR-0028 (posting stays with the person), ADR-0049 (cards).

## Revisit when

The app is published and webhooks arrive, Meta changes the reply window or the 20-message limit, or
brands ask to answer outside the 24 hours.
