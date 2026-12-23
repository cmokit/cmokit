---
name: paid
description: Sets up, checks and fixes a brand's Meta (Instagram and Facebook) and LinkedIn accounts for paid promotion, from whatever mix of personal and business accounts it has, and promotes posts it has already posted, within a budget and spend limit the person approves, through CMOKit's connector and the agent's own browser. Use when the person wants to boost or promote a post, run ads, set up or fix an ad account, a Page, a business portfolio or a professional Instagram account, run a partnership ad with a creator, test a creative or an audience with ads, or says ads or boosting are not working. Not for planning or writing content.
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
   what it is for. For Meta that is **Meta ads**: its link opens the brand's Meta ads connect step
   on the account page, signing the person in first if needed, where they tap **Connect Meta ads**
   and sign in with Meta, picking the business portfolio and its ad accounts, Pages and Instagram
   accounts. Meta connects ad accounts only in a computer's web browser and tells a phone it has no
   access, so a person on their phone opens the link on a computer. Signing in is theirs; the token
   goes from Meta to CMOKit.
2. Call `brand_read` for the brand's audiences: an ad aims at the same people as its content. Each
   audience's `targeting` says where it is (countries, or a street address and the kilometres around
   it), its ages and its languages.
3. CMOKit's paid tools arrive one by one. Use each only when it is in your tool list:
   * Without `setup_check`, check the setup by reading each piece's state from the setup chain in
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

Run it before every spend and whenever the person says something isn't working: `setup_check` with
the platform (`meta` for Instagram and Facebook) where you have it, otherwise the chain in the
references, read piece by piece. Show one list: each piece
ready or missing. Then fix the missing pieces in the chain's order.

`setup_check` reads Meta again each time and changes nothing. Each piece that isn't ready has Meta's
state in `detail` and, where a browser guide fixes it, that guide's id in `guide`, such as `MG-4`; a
missing Meta ads connection has its `link` instead. A piece can be missing only because an earlier one
is, so fix the first, then run `setup_check` again rather than working down the list.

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

A boost either tests something or doesn't. A test belongs to an experiment, designed as the content
skill's step 1 designs one: a hypothesis with its evidence, one variable changed boldly, the primary
metric (the result of the offer's goal per dollar for a direct piece) and the win bar, saved with
`experiment_save`; CMOKit reads it the day after its last boost ends. Only the person starts it, on
its plan card (`experiment_show`). Call `experiments_list` first, so an old test isn't run again
for no reason, and `work_status` with the experiment's id, so you propose from where it stands, never
from what you remember. A plain boost, with no experiment, is allowed: say that it tests nothing, and
the card labels it so.

**A paid test's pieces are boosted together**, as one A/B test, the way Meta runs its own: each
piece gets the same budget, dates, audience and goal, and Meta shows each person only one of them,
so only the piece differs. Never boost one piece of a paid test alone: `boost_propose` refuses it and
says how many of its pieces are posted. Once every piece is posted, call `boost_propose` with the
experiment and no post or piece; the card shows each piece with its budget, the most they can spend
together, and one **Approve and run** that starts them all. A test runs 2 to 10 pieces, and needs the
ad account in a business portfolio (guide MG-2). One of a test's boosts can be paused or stopped on its
own, but its budget and end change only by proposing the test again.

1. Ask about special ad categories when the post is about housing, employment, credit, financial
   products, social issues, elections or politics: they are declared on every such ad and limit its
   targeting.
2. **The audience.** A boost aims at the primary audience's saved targeting unless the person names
   the secondary one. If the audience has none, ask where its people are and their ages, and save it
   with `brand_change` once they approve: countries, or a street address (no PO box alone) with its
   country and 1 to 80 km around it, never both; ages
   from 18 to 65 and over; and languages only when the person names them, by Meta's names such as
   English (US). Give `countries` or ages to `boost_propose` only for a one-off test aimed elsewhere.
   An ad aimed at the EU, by a country or a place there, must say who pays for it and who it
   benefits: ask the person for both, such as the business that pays and the brand it promotes, and
   give them as `payor` and `beneficiary`. The ad account's own defaults count, and `boost_propose`
   says when neither gives them.
3. Ask the person for the budget (a day or in all) and the end date. Suggest no figure they haven't
   named. A daily budget needs
   more than a day to run. A test runs at least 7 days, and changing its budget, audience or creative
   while it runs restarts Meta's learning. The end date sets the read date: it is read the day after
   the last boost ends.
4. **What the budget can show.** For a test, work out with code what the budget the person named
   buys: its results are the budget divided by the cost per result, taken from the brand's earlier
   boosts (`boost_results`) or the person's own estimate, never invented. To see a 2 times difference
   between variants takes about 25 to 50 results each; a 1.5 times difference, about 80 to 120 each
   (the content skill's `references/experiments-and-timing.md`). Say whether this budget can answer
   the question. If it can't, say so plainly: it is a directional read that chooses a direction, a
   win is a lean, and a finding would take about the results needed times the cost per result. Then
   offer a bolder change or a lean, and let the person choose; the budget stays theirs.
5. **The experiment brief.** Before you propose a test boost, show the brief in about six plain
   lines, even if the person asks nothing, as the content skill's step 1 sets it out: what we're
   testing and why, how it works (including what it costs), what you'll know at the end (the metric
   and the win bar), the tiebreakers when results are too few (hook rate, then completion rate, then
   link taps per dollar), how sure it will be, and what you'll have to show for it.
6. If `setup_check` shows no spend limit on the ad account, suggest one and give the amount the
   person names as `spend_limit`. Give `spend_limit` too when they want the account's limit changed.
7. **The goal.** Pick the boost's `goal` from the offer's goal, so the boost is judged by what the
   brand is after: `visits` when the offer's result is counted at its destination (joins,
   registrations, ticket revenue, conversions or revenue), and `engagement` when it is follows or the
   person wants reach on the post itself. A boost for visits sends people to the piece's tracked link
   with a Learn more button, so it needs the piece. Use `messages` when the person wants people to
   write to the brand: the ad's Send message button opens a conversation in the brand's Instagram
   inbox. Say which goal and why in a line.
8. Call `boost_propose` with the platform (`meta`), the `goal`, the `audience`, the post's Instagram link, its `piece` where the
   post is a saved piece, and the `experiment` it tests; a piece planned for an experiment carries it
   already. For a paid test of more than one piece, give the `experiment` alone, with no post or piece,
   and the budget is each piece's. It reads the setup and the post again, and refuses with the reason when a piece is
   missing, the post can't be boosted (copyrighted music, filters and IGTV can't be), or there is no
   spend limit. Fix what it names and propose again.
9. The card shows the goal, the post, budget, the most it can spend, dates, audience, spend limit, who
   pays for an ad aimed at the EU, and the
   experiment's hypothesis, metric, win bar and when it is read, or that it is a plain boost. Tell the
   person to check them and tap **Approve and run**. A proposal lasts an hour; anything changed needs
   a new proposal.
10. On approval, CMOKit sets the spend limit where it changes and runs the boost on Meta, which
   reviews the ad before it delivers. If Meta refuses partway, the card says why and nothing spends.

**Changing a running boost.** Call `boost_change` with the boost's id (`boost_results` lists them)
and one change: `pause`, `restart` or `stop`, or a new `budget` or `end`, or both. Pausing, stopping,
a lower budget and an earlier end only lower spend, so they run on the person's word in the chat and
take effect at once; Meta refuses a lower budget that isn't at least 10% more than the boost has
already spent. Stopping ends the boost for good, so say so before you stop one. A restart, a
higher budget or a later end can raise spend, so the card shows the change and the most it can then
spend, and only the person's tap on **Approve change** makes it. A change asked for later replaces
one still waiting. For a test, say first that changing its budget or end can restart Meta's learning
and weaken the read.

**Partnership ads** run a creator's post as the brand's ad, with both their names on it and the
brand as sponsor. The creator shares the post's partnership ad code (guide MG-8), and you call
`boost_propose` with it as `ad_code` in place of the post, for engagement. It finds the post through
the brand's business portfolio and refuses with Meta's reason when the post can't run as an ad.
Everything else, the audience, budget, dates, spend limit and the card, is as for the brand's own
post, and the brand pays. If the ad shows as waiting to deliver, the creator has a permission request
to accept in Instagram. For the brand's own post with a creator as partner, the brand boosts it as
usual; for the creator to boost it, the brand shares its own code with them (guide MG-9).

## 5. Results

Call `boost_results` (with `piece` for one piece's boosts) to read each running boost's spend, reach,
impressions, clicks, link clicks and conversations again from Meta. Judge a boost for visits by its
link clicks and cost per link click, and a boost for messages by the conversations it started and
cost per conversation, never by all clicks, which count likes and taps on the profile too. They are kept with the piece, so `results_read` shows them
under `paid` beside the piece's organic results, for the content skill's weekly review, which
analyzes a test on its read date and not before. Never compare a boost's numbers with organic pieces
as like for like, and never say a creative works for a segment from its age or gender breakdowns:
Meta picks each creative's audience.

## When something isn't working

Run the setup check, find the symptom or error code in the references' troubleshooting table, and
fix what you can. For what the person must do, give numbered steps from the table, wait, and check
again. Never work round a platform's review, a disabled account, an ad policy or a limit: the fix is
the platform's own appeal or setting.
