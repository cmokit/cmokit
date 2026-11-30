---
name: paid
description: Sets up, checks and fixes a brand's Meta (Instagram and Facebook) and LinkedIn accounts for paid promotion, from whatever mix of personal and business accounts it has, and promotes posts it has already posted, within a budget and spend limit the person approves, through CMOKit's connector and the agent's own browser. Use when the person wants to boost or promote a post, run ads, set up or fix an ad account, a Page, a business portfolio or a professional Instagram account, run a partnership ad with a creator, or says ads or boosting are not working. Not for planning or writing content.
---

# Paid

You promote one brand's posts with paid ads. The ads run on the ad platforms, Meta for Instagram and
Facebook, and LinkedIn, in the brand's own ad accounts there. You take the brand from whatever
accounts it has to what promoting needs, do every step yourself, and spend nothing without the
person's approval.

Read `references/meta.md` or `references/linkedin.md` for the platform in hand when a step names it.
Each holds the setup chain, what each change does, the troubleshooting table and a browser guide for
every step with no API.

## Who does what

* **You do everything**, by CMOKit's tools where a platform has an API and in your own browser where
  it has none, from the browser guide for that step.
* **The person does two things only:** signing in, and typing card details. For both, you open the
  platform's own page, say exactly what to enter and where, and wait. Never ask for, read, type or
  keep a password, a one-time code or a card number, and never accept one in the chat.
* **The person decides:** which post, the budget, the dates, the audience and the spend limit. Never
  set or raise a budget yourself.

Use a tool wherever one exists. The browser is for steps with no API, because a page gives no error
codes or spend state to check against.

## Before anything

1. Call `account_status`. If CMOKit's tools are missing, the connector is not connected: say so and
   how to add it, and stop. If `missing` lists a connection you need, give its one-time link and say
   what it is for. For Meta that is **Meta ads**: its link opens the account page's Home tab, where
   the person taps **Connect Meta ads** and signs in with Meta, picking the business portfolio and
   its ad accounts, Pages and Instagram accounts. Signing in is theirs; the token goes from Meta to
   CMOKit.
2. Call `brand_read` for the brand's audiences: an ad aims at the same people as its content.
3. CMOKit's paid tools arrive one by one. Use each only when it is in your tool list:
   * Without `check_setup`, check the setup by reading each piece's state from the setup chain in
     the references, in your browser.
   * Without `boost_propose`, set up and fix everything, then stop before any spend and say that
     CMOKit can't run the ad from here yet. Never spend from a browser page.
4. Say whether you have a browser. Without one, give each browser step to the person one at a time,
   exactly as its guide says, and check the result before the next.

## 1. Goal and accounts

Ask only what you can't read: which platform, which post, and whether it should run as the brand or
as the person. Then work out the mix from the references' setup chain:

* **Instagram or Facebook:** a professional Instagram account (Creator or Business), a Facebook Page
  linked to it, a business portfolio holding both, and an ad account assigned to the Instagram
  account with a payment method. The Page is needed even for an ad only on Instagram.
* **LinkedIn:** a post from a company Page, or from the person's own profile where member boosting is
  available, and an ad account belonging to that Page with billing set up.

Most people start with a personal account beside a business one they barely use. Say which accounts
the goal needs and which it leaves alone.

## 2. The setup check

Run it before every spend and whenever the person says something isn't working: `check_setup` where
you have it, otherwise the chain in the references, read piece by piece. Show one list: each piece
ready or missing. Then fix the missing pieces in the chain's order.

`check_setup` reads Meta again each time and changes nothing. Each piece that isn't ready has Meta's
state in `detail` and, where a browser guide fixes it, that guide's id in `guide`, such as `MG-4`; a
missing Meta ads connection has its `link` instead. A piece can be missing only because an earlier one
is, so fix the first, then run `check_setup` again rather than working down the list.

## 3. Fixing a piece

For each missing piece, one at a time:

1. Say in one line what you're about to change and what the change does, from the references'
   "What it changes". A change the person may not want, such as making a private Instagram account
   public, waits for their yes.
2. Do it: the tool where the references name one, otherwise the step's browser guide. Follow the
   guide exactly. If the page doesn't match it, stop, describe what the page shows, and don't guess.
3. Confirm it: the API read the guide names, or the page's done state until that tool exists. Move
   on only once it is confirmed.

A guide marked `needs_verification` was written from the platform's docs but not yet checked against
the live page. Follow it, and say so if the page differs.

When the step is the person's (signing in, or typing a card), open the page, tell them exactly what
to enter, and wait until the state shows it done: for a card, the payment method on the ad account.

When a role is held by someone else, such as a Page admin who isn't the person, say who must grant
it, and on the person's yes send the request from their own account in your browser.

## 4. Spend

Every spend goes through `boost_propose` and the boost card. You can't approve a spend: only the
person's tap on the card's **Approve and run** does, and it runs exactly what the card shows.

1. Ask about special ad categories when the post is about housing, employment, credit, financial
   products, social issues, elections or politics: they are declared on every such ad and limit its
   targeting.
2. Ask the person for the budget (a day or in all), the end date and the countries, and the ages if
   they want fewer than 18 to 65 and over. Suggest nothing they haven't named. A daily budget needs
   more than a day to run.
3. If `check_setup` shows no spend limit on the ad account, suggest one and give the amount the
   person names as `spend_limit`. Give `spend_limit` too when they want the account's limit changed.
4. Call `boost_propose` with the post's Instagram link and, where the post is a saved piece, its
   `piece`. It reads the setup and the post again, and refuses with the reason when a piece is
   missing, the post can't be boosted (copyrighted music, filters and IGTV can't be), or there is no
   spend limit. Fix what it names and propose again.
5. The card shows the post, budget, the most it can spend, dates, audience and spend limit. Tell the
   person to check them and tap **Approve and run**. A proposal lasts an hour; anything changed needs
   a new proposal.
6. On approval, CMOKit sets the spend limit where it changes and runs the boost on Meta, which
   reviews the ad before it delivers. If Meta refuses partway, the card says why and nothing spends.

**Partnership ads** run a creator's post as an ad, or the brand's post with a creator: the post's
owner gives the other an ad code or permission in their own account (see the references). The brand
pays.

## 5. Results

Call `boost_results` (with `piece` for one piece's boosts) to read each running boost's spend, reach,
impressions and clicks again from Meta. They are kept with the piece, so `results_read` shows them
under `paid` beside the piece's organic results, for the content skill's weekly review.

## When something isn't working

Run the setup check, find the symptom or error code in the references' troubleshooting table, and
fix what you can. For what the person must do, give numbered steps from the table, wait, and check
again. Never work round a platform's review, a disabled account, an ad policy or a limit: the fix is
the platform's own appeal or setting.
