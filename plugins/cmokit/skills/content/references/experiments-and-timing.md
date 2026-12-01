---
schema_version: 1
as_of: 2026-11-28
refresh_every: quarterly
refresh_after: 2027-02-28
---
# Experiment design and timing for organic content and paid ads (small creators)

This file tells the content skill how far it can trust a comparison between pieces, ads or page changes for a creator with a small following, a small ad budget and a few hundred page visits a week. The skill would use it in step 1 (cadence, what to try), step 7 (weekly review: when a difference can be called) and step 8 (conversion review: judging a page change), and whenever the creator asks about running an ad test. Figures from platforms are cited with their date; anything marked "ours" is a CMOKit starting point, not a sourced fact.

## What most changes what the skill should do

- **Step 7's "4 pieces per side" cannot produce a reliable call on views or registrations.** With 4 vs 4, an exact rank test can reach p below 0.05 only if every piece on one side beats every piece on the other (ours, computed). If views are as skewed as vendor data suggest [S23], two groups of 4 with no real difference differ by more than 1.5x in their mean about half the time or more (ours, simulated). Implication: compare medians or ranks, label 4 to 5 per side "a lean, not a finding", and count how many comparisons were made, since slicing by format, audience, offer and hook multiplies false positives [S34].
- **Step 8's rule (100 visits per side, difference at least 2 standard errors) only detects very large changes, and its weekly re-checks inflate false positives.** At a 10% join rate, 100 visits per side can only call a jump to about 18.5% (an 85% relative lift), and an effect that size is caught only about half the time (ours, computed with the skill's own formula). "Keep the change for another week" is repeated peeking, which raises the false positive rate well above the nominal level [S27][S32]. Implication: fix the number of looks (or the visit count) before the change goes live, and say up front what size of change the page's traffic can detect.
- **Paid tests need a budget set from the cost per result, not a "small budget".** Meta's systems still work around roughly 50 optimization events a week per ad set [S17]; TikTok says volatility declines after about 25 results and asks for at least 7 days and 80% estimated power [S2][S3]. Detecting a 1.5x difference in results per dollar needs roughly 80 to 120 results per cell (ours, computed). Implication: before any ad test, the skill should multiply expected cost per registration by those counts and tell the creator whether the test can answer the question at their budget.
- **In Meta ads, creative also chooses the audience.** Meta's retrieval system matches each creative to the people it predicts will respond [S7], so a creative A/B test measures "this creative plus the audience the system finds for it", and age or gender breakdowns inside a test show who was reached, not which segment the creative works for (ours, from [S7][S13]). Implication: the skill should not tell a creator that a creative "works for" a segment from breakdowns alone.
- **Trial reels are the closest thing to a free organic test, but they test reach among strangers, not conversion.** Instagram shows them to non-followers first, gives views, likes, comments and shares after about 24 hours, compares with past trials, and can auto-share to followers based on views in the first 72 hours [S8][S9]. Implication: use them to compare hooks or topics on discovery, read at 24 to 72 hours, and never compare a trial reel's numbers with a normal reel's.
- **Posting time is a weak lever; consistency is the one Instagram's head stresses.** Vendor "best time" studies disagree with each other [S24] and are correlational [S21]; Mosseri's advice is a sustainable schedule [S19]. Implication: pick a consistent slot near the creator's follower activity and do not spend tests on posting time.

## Findings

### Isolating creative, targeting and segment

- **Meta A/B test (Experiments).** Splits the targeted people randomly so each sees only one variation; tests one variable (creative, targeting, placement, optimization) across 2 to 5 variations; picks a winner on a key metric that should reflect the real goal; reports confidence as the chance of getting the same result if the test were rerun, and low confidence means do not act [S13] (practitioner reading of Meta's tool, moderate). Meta's developer docs confirm mutually exclusive audiences, "Select only one variable per test", and that longer schedules, larger reach and higher budgets give more significant results; they give no minimum duration or budget [S4] (primary, strong). A practitioner reports results tend to be worse during A/B tests, likely because the split restricts delivery [S13] (weak).
- **Meta Creative Testing (inside an ad set).** 2 to 5 duplicated test ads, Highest Volume bidding only, Meta recommends using no more than 20% of the budget, default duration appears to be 7 days, each person sees one test ad, spend is kept roughly even, results in Experiments with age and gender breakdowns; after the test Meta stops evening out spend, so the winner may not get the most budget [S14] (practitioner, moderate; Meta's own help page unfetchable). The same practitioner uses about 50 optimized events a week as the bar for meaningful results and advises testing meaningfully different concepts, not small tweaks [S14] (weak).
- **Overlap.** Meta lets only the highest-value of an advertiser's competing ads into an auction; a problem only when it stops an ad set delivering [S15] (practitioner, weak). A/B tools avoid it by splitting people [S4].
- **Creative as targeting.** Meta's Andromeda system organizes ads in an index trained jointly with retrieval models to capture relationships between people's interests and ads, and Meta expects creative volume and diversity to grow [S7] (primary, strong for how it works; Meta's own 22% ROAS claim is self-reported). Inference (ours): with broad or Advantage+ targeting, holding "targeting" constant does not hold the delivered audience constant.
- **Segments.** Looking across many subgroups without correction produces spurious winners, and Simpson's paradox can reverse a pooled result [S34] (vendor docs, moderate). A segment finding from a small test is a hypothesis for a follow-up test, not a result [S34].
- **Conversion lift (holdout).** Meta splits accounts into a test group that sees ads and a control group that does not; access is limited (through a Meta representative), and breakdowns appear only once test and control together reach 100 conversions [S5] (primary, strong). Not realistic for a solopreneur (ours).
- **TikTok split testing.** Divides the audience into two groups that each see one version; testable variables include targeting, placement, bidding and optimization, budget strategy, creative, catalog, a custom multi-variable option and Smart+; uses a 90% confidence level and declares a winner only when significant [S1] (primary, January 2026). Best practices: start from a hypothesis, make the two versions differ significantly, budget for at least 80% estimated power (shown when setting up), run at least 7 days and at most 60, use a large audience, do not edit once running [S2] (primary, November 2026).

### Instagram trial reels

- Shown to non-followers first; followers do not see them in Feed, Reels or the profile grid unless the creator shares them, though they may see them in DMs or audio, location or filter pages [S8] (primary).
- Views, likes, comments and shares appear about 24 hours after posting, with a comparison against the creator's previous trials; optional auto-share to followers if views in the first 72 hours are good, with "performing well" not defined [S8][S9] (primary). The newsroom post was updated 26 June 2025 [S9].
- Eligibility reported as public accounts with at least 1,000 followers [S10] (news, moderate; not confirmed on a primary page).
- Reading them (ours): compare trials with trials, hold everything but the hook or topic constant, read at the same age (24 hours, then 72), and treat a trial's audience as strangers. They do not carry a Story sticker or profile-link context, so they say little about registrations.

### Sample size, significance and small budgets

- **Rule of thumb.** For 80% power at a two-sided 5% level, each side needs about n = 16 times variance divided by the squared difference (Lehr's rule), with variance p(1 minus p) for a rate [S27][S30] (strong). Computed (ours): at a 10% join rate, a 50% relative lift needs about 576 visits per side; a 25% lift about 2,300. Correlated data (the same people visiting repeatedly) need more [S30].
- **Small tests exaggerate.** Underpowered tests that reach significance overstate the effect (the winner's curse); with typical success rates around 10%, even a properly powered test at alpha 0.05 gives a false positive about 22% of the time, and results near p = 0.05 replicate poorly [S29] (peer-reviewed, March 2026, strong).
- **Small samples can still find big effects.** Effect size matters more than sample size; startups should look for large wins, and variance reduction from pre-period data (CUPED) or longer tests add power [S31] (vendor, moderate). This supports testing bold differences, not tweaks, when traffic is small.
- **Peeking.** Checking repeatedly and stopping at significance can push a nominal 5% error to 26% in Miller's example; fix the sample size in advance, or use sequential or Bayesian designs built for interim looks [S27] (practitioner, foundational 2010/2013, strong). Always-valid p-values allow stopping whenever one looks, at some cost in power [S28] (study, strong).
- **Bayesian is not a free pass.** Daily peeking raised a Bayesian expected-loss rule's false switches from 2.5% to 11.8% [S32]; Spotify's simulations show "stop when P(B beats A) passes 0.95" behaves like p below 0.05 under peeking, while Bayes-factor stopping with a proper prior kept false positives at or below 5% [S33] (practitioner and vendor, moderate). A Bayesian "chance B is better" is easier for a creator to read, but needs a stopping rule fixed in advance.
- **Organic is observational.** No platform randomizes followers between two organic posts, so organic comparisons mix the content with timing, topic, trends and what else was posted (ours). Buffer's TikTok data show median views flat across posting frequencies while the 90th percentile rises, that is, outcomes are driven by rare hits [S23] (vendor, moderate), which is why means over a handful of posts are unstable.
- **Ad counts needed (ours, computed).** To detect, at 80% power and 5% two-sided, a 2x difference in results per dollar takes about 25 to 50 results per cell; 1.5x about 80 to 120; 1.3x about 200 to 260. At a $5 cost per registration, a 1.5x test is roughly $1,000 of spend.

### Learning phase and when to read paid results

- Meta's API reports learning status as learning, success or fail, counts conversions since the last significant edit, and now has "dynamic learning phase" fields with variable conversion and day thresholds whose values it does not publish [S6] (primary). Meta's October 2026 post repeats about 50 conversions a week and says ad sets below that cost about 28% more per purchase, without methods [S17] (news reporting a primary post, moderate). Advertisers report learning tracked to 10 events over up to 3 days for some accounts [S16] (practitioner, weak).
- Significant edits (creative, budget, bid, audience, placement, objective) restart learning; budget changes above about 20% in a day usually count [S38] (practitioner, weak).
- TikTok: learning lasts about 7 days and volatility declines after about 25 results; avoid pausing and re-triggering edits [S3] (primary, June 2026).
- Scaling: with a confident winner, turn off losers and raise the winner's budget slowly [S13] (practitioner, weak).

### Timing and cadence

- **Posting time.** Instagram's Feed ranking lists when a post was shared among its signals, with no weight given, and offers no best-time advice [S11] (primary, 2023). Buffer (9.6 million posts, 2024 to 2025) finds midweek midday strongest but quantifies no gap, uses its own users and reports correlation [S21] (vendor, weak to moderate); Buffer relays Mosseri's advice to post 30 to 60 minutes before the audience comes online [S21] (secondhand, weak). Buffer, Sprout Social and RecurPost name different best times because they average across mixed accounts [S24] (practitioner, weak). TikTok's analytics show when followers are most active but recommend no time [S26] (primary).
- **Frequency.** Mosseri (2026): the optimal schedule is the one you can sustain, "twice a week for two years" beats daily for two months [S19] (news quoting his broadcast channel, moderate). In 2021 he suggested about two feed posts a week and two Stories a day [S20] (news, moderate, dated). Buffer's within-account models: Instagram reach per post about 12% higher at 3 to 5 posts a week than at 1 to 2, with diminishing returns after [S22]; TikTok views per post about 17% higher at 2 to 5 a week than at 1, gains coming from more chances of a hit [S23] (vendor, moderate). LinkedIn recommends company pages post at least once a day [S25] (primary, undated). The skill's "2 to 3 Reels a week plus about one carousel" (ours, in reels.md) sits inside Buffer's 3 to 5 range: confirmed.
- **Distribution curve.** Reels go first to a small audience predicted to like them, then wider if they perform [S12] (primary, February 2025). Mosseri said most recommendations happen in the first day or two [S18] (practitioner reporting a July 2026 Q&A, moderate). Implication (ours): read hook signals at 48 hours, read every piece at the same age (7 days) for the weekly review, and count registrations by a fixed window after posting.

### The marketing team's hypotheses, checked

| Hypothesis | Verdict | Why |
|---|---|---|
| One hypothesis per experiment | Holds | TikTok asks for a hypothesis before setup [S2]; one primary metric avoids the multiple-comparison problem [S34]. |
| One variable at a time | Holds, qualified | Meta: one variable per test [S4]. But the change on that variable must be large to be detectable at small scale [S2][S14][S31]; TikTok also offers multi-variable tests [S1]. "One variable, changed boldly." |
| Small budget and short duration | Needs qualifying | At least 7 days (TikTok minimum [S2], Meta default [S14]); budget must buy enough results (about 25 to 50 a week per cell [S3][S17]). A small budget only detects large differences (ours, computed). |
| Measure against the goal via UTM, not views | Holds, qualified | Meta's winner metric should be the real goal [S13]; `utm_content` exists to tell creatives apart [S35]. But registrations are few, so views, skip rate and retention stay the hook's leading signals; tagged links miss people who return later by search or typing, and in-app links can lose referrers (TikTok and messaging apps lost all referrer data in a 2023 test, though UTM tags in the URL itself survive) [S36]. |
| Dated reference files per platform | Holds | Pages change often: TikTok's split-test pages updated January and November 2026 [S1][S2], Meta's learning phase moving [S6][S16], trial reels updated June 2025 [S9]. |

### Compared with SKILL.md steps 7 and 8

- Step 7 ("at least four pieces per side", skip rate and retention as hook signals): the signals are confirmed by the measures in reels.md, but 4 per side is underpowered (see top). Contradicts nothing in reels.md; extends it with medians, ranks and a count of comparisons made.
- Step 8 (100 visits, 2 standard errors, one change at a time, before vs after): one change at a time and the warning about holidays and launches are confirmed [S4][S34]. 2 standard errors is about a two-sided 5% test, appropriate once; repeated weekly re-checks of the same change are peeking [S27]. With fewer than about 10 joins per side the normal approximation is weak (ours): an exact test or a beta-binomial "chance it improved" is safer. The before vs after design is not randomized; alternating the change on and off by week would control for trends better (ours).

## Where sources disagree

- **Learning phase size.** Meta's October 2026 post says about 50 conversions a week [S17]; practitioners see 10 events over 3 days [S16]; the API now exposes variable thresholds [S6]; TikTok says about 25 results [S3].
- **Best posting time.** Buffer, Sprout Social and RecurPost each name different days and hours [S24].
- **Test length.** TikTok: 7 to 60 days [S2]; Meta's creative test defaults to 7 [S14]; an agency recommends at least 30 days for Meta A/B tests [S37].
- **Confidence level.** TikTok uses 90% [S1]; the skill's 2 standard errors is about 95%; Kohavi et al. argue for stricter thresholds such as 0.005 [S29].
- **Bayesian and peeking.** Some vendors present Bayesian tests as safe to monitor; Robinson and Spotify show common Bayesian stopping rules are not [S32][S33].

## Open questions / could not check

- Meta's own Business Help Center pages (A/B testing, learning phase, creative testing, audience overlap) were unfetchable (robots disallowed); Meta's figures here come from developer docs, a Meta post via PPC Land, or practitioners.
- Whether Meta's A/B test or Creative Testing works on boosted Instagram posts, and their minimum budgets: not found.
- Trial reels eligibility on a primary Instagram page, and whether trial reels report profile visits or link taps: not found.
- Mosseri's "first day or two" quote has no transcript [S18]; his posting-time advice is secondhand [S21].
- No peer-reviewed study of posting time effects on Instagram Reels was found.
- Unfetchable: jonloomer.com/learning-phase (site error), searchengineland.com creative-as-targeting article (rate limited twice), businessinsider.nl 2021 posting-frequency article (fetch error).

## Sources

| id | title | publisher | URL | source_type | published | verified_on |
|---|---|---|---|---|---|---|
| S1 | About Split Testing | TikTok Ads Manager | https://ads.tiktok.com/help/article/split-testing?lang=en | primary | 2026-01 (last updated) | 2026-11-28 |
| S2 | Split Test Best Practices | TikTok Ads Manager | https://ads.tiktok.com/help/article/split-test-best-practices?lang=en | primary | 2026-11 (last updated) | 2026-11-28 |
| S3 | Learning Phase | TikTok Ads Manager | https://ads.tiktok.com/help/article/learning-phase-faq | primary | 2026-06 (last updated) | 2026-11-28 |
| S4 | Split Testing (Marketing API) | Meta for Developers | https://developers.facebook.com/docs/marketing-api/guides/split-testing | primary | undated | 2026-11-28 |
| S5 | Lift Study (Marketing API) | Meta for Developers | https://developers.facebook.com/docs/marketing-api/guides/lift-studies | primary | undated | 2026-11-28 |
| S6 | Ad Campaign Learning Stage Info | Meta for Developers | https://developers.facebook.com/docs/marketing-api/reference/ad-campaign-learning-stage-info | primary | undated | 2026-11-28 |
| S7 | Meta Andromeda: next-gen personalized ads retrieval engine | Engineering at Meta | https://engineering.fb.com/2024/12/02/production-engineering/meta-andromeda-advantage-automation-next-gen-personalized-ads-retrieval-engine/ | primary | 2024-12-02 | 2026-11-28 |
| S8 | Trial reels: try content with non-followers first | Instagram Creators | https://creators.instagram.com/blog/instagram-trial-reels | primary | 2024-12-10 | 2026-11-28 |
| S9 | Test Content With Non-Followers Using Trial Reels | Meta Newsroom | https://about.fb.com/news/2024/12/trial-reels-try-content-non-followers-first/ | primary | 2024-12-10, updated 2025-06-26 | 2026-11-28 |
| S10 | Instagram opens up trial reels feature to more creators | BetaNews | https://betanews.com/2025/07/14/instagram-opens-up-trial-reels-feature-to-more-creators/ | news | 2025-07-14 | 2026-11-28 |
| S11 | Instagram Ranking Explained | Instagram | https://about.instagram.com/blog/announcements/instagram-ranking-explained | primary | 2023-05-31 | 2026-11-28 |
| S12 | Helping creators of all sizes break through | Instagram Creators | https://creators.instagram.com/blog/helping-creators-of-all-sizes-break-through | primary | 2025-02-26 | 2026-11-28 |
| S13 | How to create an A/B test in Meta Experiments | Jon Loomer Digital | https://www.jonloomer.com/how-to-create-an-a-b-test-in-meta-experiments/ | practitioner | undated | 2026-11-28 |
| S14 | Meta's Creative Testing Tool: setup, strategy, and results | Jon Loomer Digital | https://www.jonloomer.com/meta-creative-testing/ | practitioner | undated | 2026-11-28 |
| S15 | Facebook audience and auction overlap | Jon Loomer Digital | https://www.jonloomer.com/facebook-auction-overlap/ | practitioner | undated | 2026-11-28 |
| S16 | Is the learning phase changing? | Jon Loomer Digital | https://www.jonloomer.com/qvt/is-the-learning-phase-changing/ | practitioner | undated | 2026-11-28 |
| S17 | Meta says ad sets under 50 weekly conversions cost 28% more per purchase | PPC Land | https://ppc.land/meta-says-ad-sets-under-50-weekly-conversions-cost-28-more-per-purchase/ | news | 2026-10 | 2026-11-28 |
| S18 | Instagram reel recommendations lifespan | Kontentino | https://www.kontentino.com/q-and-a/instagram-reel-recommendations-lifespan/ | practitioner | 2026-07-08, updated 2026-07-20 | 2026-11-28 |
| S19 | Adam Mosseri Instagram posting schedule advice | Tech Issues Today | https://techissuestoday.com/adam-mosseri-instagram-posting-schedule-advice | news | 2026-01-30 | 2026-11-28 |
| S20 | Instagram chief Adam Mosseri offers insights on how to grow reach | Social Media Today | https://www.socialmediatoday.com/news/instagram-chief-adam-mosseri-offers-insights-on-how-to-grow-reach-algorith/601667/ | news | 2021-06-10 | 2026-11-28 |
| S21 | Best time to post on Instagram: data from 9.6M posts | Buffer | https://buffer.com/resources/when-is-the-best-time-to-post-on-instagram/ | vendor | 2026-09-23 | 2026-11-28 |
| S22 | How often should you post on Instagram | Buffer | https://buffer.com/library/how-often-to-post-on-instagram/ | vendor | 2025-08-13 | 2026-11-28 |
| S23 | How often should you post on TikTok | Buffer | https://buffer.com/resources/how-often-should-you-post-on-tiktok/ | vendor | 2025-10-08 | 2026-11-28 |
| S24 | The best time to post on Instagram: why the studies disagree | Coruzant | https://coruzant.com/digital-strategy/best-time-to-post-instagram/ | practitioner | 2025-05-27 (dates inconsistent) | 2026-11-28 |
| S25 | What's the optimal frequency of updates on a company page | LinkedIn Marketing Solutions | https://business.linkedin.com/marketing-solutions/blog/w/whats-the-optimal-frequency-of-updates-on-a-company-or-showcase-page-asklms | primary | undated | 2026-11-28 |
| S26 | Analytics intro | TikTok Creator Academy | https://www.tiktok.com/creator-academy/en/article/tool-analytics-intro | primary | undated | 2026-11-28 |
| S27 | How Not To Run an A/B Test | Evan Miller | https://www.evanmiller.org/how-not-to-run-an-ab-test.html | practitioner | 2010-04-18, updated 2013-05 | 2026-11-28 |
| S28 | Always Valid Inference: Bringing Sequential Analysis to A/B Testing (Johari, Pekelis, Walsh) | arXiv | https://arxiv.org/abs/1512.04922 | study | 2015-12 (v3 2019) | 2026-11-28 |
| S29 | Power Analysis is Essential (Kohavi, Gelman, Imbens et al.), Econ Journal Watch 23(1) | Columbia (author copy) | https://sites.stat.columbia.edu/gelman/research/published/KohaviEtAlMarch2026.pdf | study | 2026-03 | 2026-11-28 |
| S30 | All about Sample-Size Calculations for A/B Testing (Zhou, Lu, Shallah), CIKM 2023 | arXiv (ar5iv) | https://ar5iv.labs.arxiv.org/html/2305.16459 | study | 2023 | 2026-11-28 |
| S31 | You don't need large sample sizes to run A/B tests | Statsig | https://statsig.com/blog/you-dont-need-large-sample-sizes-ab-tests | vendor | 2024-12-12 | 2026-11-28 |
| S32 | Is Bayesian A/B testing immune to peeking? Not exactly (Robinson) | Variance Explained via R-bloggers | https://www.r-bloggers.com/2015/08/is-bayesian-ab-testing-immune-to-peeking-not-exactly/ | practitioner | 2015-08-20 | 2026-11-28 |
| S33 | Why not Bayes | Spotify Confidence | https://confidence.spotify.com/why-not-bayes | vendor | 2026 (undated page) | 2026-11-28 |
| S34 | Experimentation problems | GrowthBook docs | https://docs.growthbook.io/using/experimentation-problems.md | vendor | undated | 2026-11-28 |
| S35 | URL builders: collect campaign data with custom URLs | Google Analytics Help | https://support.google.com/analytics/answer/10917952 | primary | undated | 2026-11-28 |
| S36 | Dark social falsely attributes significant percentages of web traffic as direct | SparkToro | https://sparktoro.com/blog/new-research-dark-social-falsely-attributes-significant-percentages-of-web-traffic-as-direct | practitioner | 2023-04-27 | 2026-11-28 |
| S37 | A/B testing with Meta's tools | Capacity Interactive | https://capacityinteractive.com/blog/a-b-testing-with-metas-tools/ | practitioner | 2024-07-25 | 2026-11-28 |
| S38 | Facebook learning phase | WordStream | https://www.wordstream.com/blog/facebook-learning-phase | practitioner | undated | 2026-11-28 |
| U1 | Meta Business Help Center, About the learning phase | Meta | https://www.facebook.com/business/help/112167992830700 | primary | n/a | unfetchable |
| U2 | Is the learning phase 10 or 50 events? | Jon Loomer Digital | https://www.jonloomer.com/learning-phase/ | practitioner | n/a | unfetchable |
| U3 | Creative targeting is fragmenting Meta audiences | Search Engine Land | https://searchengineland.com/creative-targeting-fragmenting-meta-audiences-486368 | news | n/a | unfetchable |
| U4 | Instagram gives some influencers recommendations on how much to post | Business Insider NL | https://www.businessinsider.nl/instagram-gives-some-influencers-recommendations-on-how-much-to-post-2021-1/ | news | 2021-01 | unfetchable |
