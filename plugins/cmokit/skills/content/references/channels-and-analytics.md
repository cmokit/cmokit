---
schema_version: 1
as_of: 2026-11-28
refresh_every: monthly
refresh_after: 2026-12-28
---
# Channels and analytics: Instagram, TikTok, LinkedIn

What each platform's recommendation system rewards now, what changed beyond `references/reels.md`, which numbers each platform shows a creator, and which number answers which question (discovered, trusted or wanted, acted on). The skill uses it in step 1 (format and job per piece), step 6 (caption, hashtags, link route, boost-safe music) and step 7 (which numbers to ask for and how to read them). Platform claims are kept apart from vendor studies. Refreshed monthly because algorithms and features change often.

## What most changes what the skill should do

* **Sends per reach is Instagram's own discovery metric; likes per reach is its follower metric.** Mosseri named watch time, likes and sends as the top three ranking signals, said sends weigh more for reaching non-followers and likes more for followers, and in Nov 2026 called sends per reach "probably one of the most important metrics" for a new creator [S2][S3]. Implication: in step 7 ask for sends (shares) and likes divided by reach, and make sends per reach the lead discovery number (reels.md's "shares and share rate" points the same way).
* **Originality now governs recommendation eligibility for photos and carousels too, not only Reels.** Since 30 Apr 2026 an account whose posts in a rolling 30 days are mostly reposts loses recommendation to non-followers across Explore and feeds; screenshots of others' posts and low-effort edits (watermark, speed change) do not count as original [S6][S7]. Implication: the light check should flag any piece that reuses someone else's post or a screenshot, on every format, and suggest Collab, Story share or repost instead.
* **Insights now give rates, not just counts.** Instagram added skip rate (first 3 seconds) and a retention chart in Aug 2025, and share rate and skip rate as percentages plus views over time in Apr 2026; LinkedIn added saves, sends, followers gained per post and in-network versus out-of-network views in Nov 2026 [S14][S16][S43]. Implication: `reported` should hold skip rate, share rate, average watch time, follower versus non-follower reach and (LinkedIn) out-of-network share, so the review compares rates, not counts.
* **Boost-readiness depends on music.** Reels with copyrighted music cannot be boosted, and content with licensed music cannot run as a partnership ad; Instagram points creators to the Meta music library's royalty-free tracks [S19][S20]. Implication: for any piece the person may boost or a partner may amplify, the Edits checklist should say "royalty-free track from Meta's library" rather than any licensed track.
* **Trial reels are open to every professional account.** They show a Reel to non-followers first [S11]. Implication: use trial reels for the "one piece in five tries something new" rule in step 1, so a test does not cost follower reach; record that a piece ran as a trial so its numbers are not compared with follower-seeded pieces.
* **Hashtags are capped at five and do not lift reach on Instagram.** Mosseri said hashtags don't improve visibility but describe the post; Instagram began enforcing five per caption in Dec 2025 [S8]. Implication: step 6 writes at most five topical hashtags and puts discoverability into plain keywords in the caption and on-screen text, which reels.md already advises.

## Findings

### Instagram

**What ranking rewards (platform's own words)**
* Each surface predicts different actions. Feed: dwell of a few seconds, comment, like, share, tap on profile photo. Stories: tap into, reply, skip. Explore: likes, saves, shares, with post popularity weighted more. Reels: reshare, watch to the end, like, visit the audio page [S1] (strong, but page dated May 2023).
* Jan 2025: watch time, likes and sends are the top three signals; watch "average watch time, likes per reach, and sends per reach"; likes slightly more important for connected content, sends for unconnected [S2] (strong, platform head quoted by news). Comments were not named [S2].
* Nov 2026: carousels with music can appear in the Reels viewer; people who flick through slides are more likely to like or send; "a deeper, richer format" [S3] (moderate: vendor blog reporting a podcast video not watched).
* Deprioritized for recommendation: low resolution, watermarked, muted, bordered, majority-text Reels, and Reels already posted on Instagram [S1][S4] (strong). This confirms reels.md's originality line.
* Recommendation needs a public account, content within the Recommendation Guidelines, and Reels of 3 minutes or less; repeated violations make the whole account ineligible for a period; Account Status (Settings, Account, Account Status) shows eligibility [S4][S5] (strong). Longer Reels are recommended "as it does shorter ones" up to that limit [S9]. The Reels camera now records up to 20 minutes, but Instagram still prioritizes recommending Reels under 3 minutes [S10] (moderate, news report).
* Originality, 30 Apr 2026: aggregators (mostly reposts in a rolling 30 days) lose recommendations for photos and carousels too; original includes your own photo series, how-tos, designed content, materially edited third-party content, and memes used as templates with added commentary or voiceover; followers still see the account [S6][S7] (strong, platform statements reported by news).
* Mosseri's year-end essay (Jan 2026): "authenticity is becoming infinitely reproducible", AI makes a market "for content from people", and it will be "more practical to fingerprint real media than fake media" [S23] (strong as his stated view; no ranking rule attached). Implication (ours): favour the person's own real footage, which the skill already assumes.

**Features a creator must know (new or changed since reels.md)**
* Reposts (Aug 2025): public Reels and posts can be reposted with credit; a repost may be recommended to the reposter's followers who don't follow the original creator. A Friends tab in Reels shows what friends liked, made, reposted or commented on [S12] (strong).
* Your Algorithm (Dec 2025, US first, English globally later): viewers see an AI summary of their interests and pick topics to see more or less of [S13] (strong, news report of launch). Implication (ours): a brand's pieces should signal one clear topic consistently, since viewers now steer by topic.
* Trial reels available to everyone (Jun 2025); Meta says 40% of creators who tried them began posting Reels more often [S11] (strong).
* Links: clickable overlay links on Reels when exporting from Edits, to Instagram profiles or public Reels only, not external sites (Mar 2026) [S21] (moderate, practitioner report). Clickable caption links are in a limited test for some Meta Verified users, up to 10 a month (Mar 2026) [S22] (moderate, news). reels.md's link table ("Caption: no, plain text") stays correct for most accounts; the Story link sticker remains the per-piece tracked link.
* Hashtags: five per caption for Reels and posts, rolling out from Dec 2025 [S8] (strong).
* Added 2026-12-25, ahead of this file's monthly review: the profile grid can be reordered from Jun 8,
  2026 (press and hold a post, Reorder grid, drag); pinned posts stay on top [S52][S53] (moderate:
  news; Instagram's own post was unfetchable). Up to 3 pinned posts [S58]
  (strong). Carousels hold up to 20 photos and videos [S51] (strong); a vendor's claim of 30 was not
  confirmed. Linking Reels into a series was removed from Oct 28, 2026, "to simplify the Reels
  experience" [S54][S55] (moderate: news, no Instagram page found). Series, episodic Reels with a tab
  on the profile, is a test with select creators [S56] (moderate, news); a US date of "the end of
  2026 or early 2027" is a vendor's [S57] (weak). Implication (ours): reels.md links a story's parts
  by numbered covers, a pinned part 1 and the caption, not by a feature.

**Analytics Instagram exposes**
* App (Reels): views, retention chart, skip rate (share of views skipped in the first 3 seconds, replacing view rate), share rate, views over time compared with the creator's usual, follower versus non-follower split, and performance tips [S14][S15][S16] (strong to moderate, news reports of platform announcements). The Apr 2026 per-post display excludes collab posts, trial reels, cross-posted and boosted content [S16].
* API (what CMOKit's server could read): views, reach, saved, shares, total_interactions and reposts across feed, Reels and Stories; `ig_reels_avg_watch_time`; `reels_skip_rate` and total view time (marked estimated or in development); follows and profile_visits listed for feed and Story media; Story navigation (tap forward, tap back, swipe forward, tap exit); `plays` and `impressions` deprecated (Apr 2025) in favour of views [S17][S18] (strong, developer docs).

**Organic versus paid**
* Boosting a Reel: 2022 business blog lists 9:16 and no copyrighted music, GIFs, interactive stickers or camera filters; it also says under 60 seconds, which may be out of date [S20] (strong but old).
* Partnership ads: a brand runs the creator's Reel, Story, post or carousel as an ad, beyond both accounts' followers; if the creator posts first and the brand boosts, the ad shows on the creator's grid; licensed music is not allowed [S19] (strong).

**Vendor studies (third party)**
* Socialinsider, 67.5M organic brand posts: carousels 0.55% engagement rate, Reels 0.52%, images 0.37%; carousels lead on saves and on views per post, Reels on comments [S24] (moderate; the page has internal inconsistencies, see disagreements).
* Emplifi via Social Media Today, 200,000+ brand profiles, 2025 data: Instagram organic reach declining for all post types; carousels and Reels perform best [S25] (moderate).

### TikTok

**What recommendation rewards (platform's own words)**
* For You ranks by predicted interactions (like, share, comment, skip) combined into a score, using what the viewer watches, likes, shares, finishes or skips, what similar users engage with, follow relationships, and video details (sound, length, hashtags, post time and region); a similarity check breaks up runs of near-identical videos [S26] (strong; page undated, assets from 2023 and 2024). Follower count is not named as a factor [S26].
* Not eligible for For You: unoriginal or reproduced content "without any new or creative changes", others' watermarks, extremely short clips, GIF-only videos, most QR codes [S28] (strong, but this is the older version of the guidelines). The Sept 2025 guidelines spread the For You eligibility list across sections and add reduced visibility for content pushing off-platform purchases where TikTok Shop operates; commercial content must be disclosed [S29] (moderate, news summary). Implication (ours): for a brand that sells events off TikTok, keep the call to action soft ("link in bio") and use the commercial content toggle when it promotes the person's own offer.
* Creator Rewards Program pays for original videos over one minute and rewards originality, play duration (watch time and finish rate), search value and engagement; needs 10,000 followers and 100,000 views in 30 days [S31] (strong). This is a pay signal, not proof the feed favours longer videos.
* Search: since Apr 2026 creators can see the keywords TikTok attaches to a video, block some and suggest others, subject to TikTok review [S32] (moderate, news with screenshots). Implication: step 6 should give a TikTok piece two or three search phrases the person can add.

**Formats**
* Photo mode (carousels) exists with music; photo upload on web and voice typing for captions were added in 2026 [S37] (weak, vendor timeline). Exact slide limits and ratios found only on vendor size guides, not checked (see open questions).

**Analytics TikTok exposes**
* Overview (7, 28, 60 days or custom): views, profile views, likes, comments, shares. Per video: views, likes, comments, shares, average watch time, watched full video (%), traffic source (For You, profile and so on), audience territories, engagement analysis (when viewers lost interest), viewer demographics, top comment keywords. Followers: locations, active times, growth [S30] (strong).

**Organic versus paid**
* Promote (in-app): 18 or older; goals of more views, followers or profile visits, leads (messages, forms), or website visits and sales; preset packs or custom budget [S34] (strong, updated Jul 2026).
* Spark Ads: a brand runs an organic post as an ad under the creator's identity using a code the creator generates in the video's Ad settings; captions can't be edited after authorization; a private video becomes public when used [S33] (strong). The page does not say how ad engagement counts toward the post.

**US status as of late 2026**
* TikTok USDS Joint Venture LLC was established 22 Jan 2026; ByteDance holds under 20%; Oracle retrains the licensed algorithm on US data; users kept the same app [S35] (moderate, news). After it, users reported reset For You feeds and upload errors, and daily US users dipped from about 92M and recovered to about 90M (SimilarWeb, via [S36], moderate). The latest dated platform change found was Aug 2026 [S37]; nothing found that changes posting rules for US creators after the transition.

**Vendor studies**
* Socialinsider, 40.7M brand videos: engagement by views 4.20% in 2025; views per post down 23% year on year, hardest for small accounts [S38] (moderate).

### LinkedIn

**What the feed rewards (platform's own words)**
* Mar 2026: ranking now uses large sequence models and LLMs to understand what posts are about, drawing on profile signals (industry, skills, experience, geography) and engagement over time; it favours "genuine insight, actionable ideas, and thoughtful perspectives" and demotes engagement bait such as "comment to agree", videos that don't match the post text, recycled or click-driven posts, pods and comment automation [S39] (strong).
* LinkedIn's Feed SR paper (Feb 2026) says the feed predicts long dwell (a type-specific threshold), contribution (like, comment, share), click and skip, combined with weights [S40] (strong, LinkedIn's own engineers; weights not given).
* LinkedIn staff via Buffer: relevance, expertise and meaningful comments; connections and followers see posts first; "Hook the people, tell them the payoff"; hashtags "a nice to have" [S41] (moderate, quoted in a vendor article).
* Video: some creators saw large drops in video impressions in the second half of 2025; LinkedIn said it now matches video to the most relevant audiences rather than distributing broadly, and that video-tab viewing rose 40% [S42] (moderate, news).

**Analytics LinkedIn exposes**
* Impressions, members reached, video views (over 2 seconds), watch time, average watch time, reactions, comments, reposts, viewer job titles, locations and companies, follower growth, top posts [S44] (strong). Nov 2026 additions: a post performance table, followers gained from a post (by name), saves and sends, in-network versus out-of-network views [S43] (moderate, news quoting LinkedIn's product director).

**Organic versus paid**
* Thought Leader Ads let a company sponsor a member's post; Creator Marketplace in Campaign Manager lets brands find opted-in creators (Jun 2026) [S45] (strong). Boosting on mobile with ad credits, minimum $10 a day for 2 days, in gradual rollout (Jun 2026) [S46] (moderate).

**Vendor studies**
* Buffer, over 1M posts: PDF document carousels earned nearly 3x the engagement of video and nearly 6x text; posts with links earned less; 2 to 5 posts a week improved impressions [S41] (moderate, vendor data).

### Cross-platform: goal to metric

| Goal (piece's job) | Instagram | TikTok | LinkedIn | Read it as |
|---|---|---|---|---|
| Be discovered (hook) | Skip rate, first seconds of retention [S14] | Watched full video %, engagement analysis drop point [S30] | Video views over 2 s against impressions [S44] | Is the opening working |
| Be discovered (spread) | Sends per reach, non-follower share of views [S2][S15] | Share count, For You share of traffic source [S30] | Out-of-network views, sends [S43] | Is the platform taking it beyond followers |
| Hold attention | Average watch time against length, retention slope [S14][S17] | Average watch time, finish rate [S30][S31] | Average watch time [S44]; long dwell is the ranking target [S40] | Is the story holding |
| Build trust or desire | Likes per reach (followers), saves and save rate on carousels [S2][S1] | Comments and top comment keywords [S30] | Comments, saves [S39][S43] | Do people want to keep or discuss it |
| Grow audience | Follows from the piece, profile visits [S18] | Profile views, follower growth [S30] | Followers gained from a post [S43] | Did a viewer choose to come back |
| Drive the action | Story link clicks, bio link clicks (profile_activity), then CMOKit registrations [S18] | Profile views, then registrations | Link clicks are not listed in creator analytics found; use UTM registrations | Did it move people to the page |

Ours: always compare rates (per reach or per view), not counts, and compare trial reels, boosted and collab posts only with their own kind, since Instagram leaves them out of the new per-post display [S16].

## Where sources disagree

* Instagram's top signals: Mosseri (2025) names watch time, likes and sends [S2]; the 2023 ranking page names likes, saves and shares for Explore and comments for Feed [S1]. Saves and comments are not ruled out, only not in his top three.
* Carousels versus Reels for reach: Socialinsider finds carousels get more views per post at every account size [S24]; Instagram's ranking emphasis and Mosseri's carousel-in-Reels-viewer remark suggest carousels now share the Reels surface [S3]. Neither is a controlled test.
* Socialinsider's Instagram page reports a 24% engagement drop in text while its table shows about 4%, and a Q3 2026 section with different figures [S24]. Treat its numbers as rough.
* Reel boost length: the 2022 page says under 60 seconds [S20]; current Ads Manager limits were not checked.
* LinkedIn video: LinkedIn reports viewing up 40% [S42]; creators report impressions down by an order of magnitude [S42]. Both can be true (narrower matching).
* LinkedIn dwell: the public Mar 2026 post doesn't mention dwell [S39]; LinkedIn's own paper makes long dwell a main target [S40].
* TikTok length: a vendor timeline claims 3 to 5 minute videos are favoured with no source [S37]; TikTok's own page names length only as a video detail [S26] and pays for over one minute [S31].

## Open questions / could not check

* TikTok's support page "How TikTok recommends content" and "TikTok algorithm explained" returned empty shells (unfetchable) [S27]. The transparency page [S26] was used instead.
* Instagram Help Center pages on Insights and boosting returned metadata only [S48]; the "Your Algorithm" announcement on about.instagram.com did too [S50]. Native Reels insights field names were taken from news reports of announcements.
* LinkedIn Help Center pages (creator analytics, document and video specs) refuse automated fetches (robots) [S47]. Document post page limits and video length limits are not verified here.
* TikTok photo mode slide count and ratio: only vendor size guides found; not verified.
* Whether Instagram's API returns follows and profile visits for Reels (the reference lists them for feed and Story only) [S18]; matters for what `results_read` can show.
* Whether Instagram Story link clicks are exposed per Story in the app and API; reels.md assumes link sticker taps are visible. Not verified in a primary source this pass.
* The Mosseri Nov 2026 podcast video [S3] was not watched.
* What happened to Reels already linked in a series on Oct 28, 2026, and where a new post lands on a
  grid that was reordered [S52][S54].
* No post-transition TikTok US statement on ranking changes was found; reports of feed resets are user reports.

## Sources

Verified "yes" means read on 2026-11-28.

| id | title | publisher | URL | type | published | verified |
|---|---|---|---|---|---|---|
| S1 | Instagram Ranking Explained | Instagram | https://about.instagram.com/blog/announcements/instagram-ranking-explained | primary | 2023-05-31 | yes |
| S2 | Instagram shares algorithm insights 2025 | Social Media Today | https://www.socialmediatoday.com/news/instagram-shares-algorithm-insights-2025/738034/ | news | 2025-01-22 | yes |
| S3 | What's working on Instagram right ... | Uppbeat | https://uppbeat.io/blog/creator-news/whats-working-on-instagram-right-now-carousels-and-sends-says-adam-mosseri | vendor | 2026-11-03 | yes |
| S4 | Tips for Improving Your Reach | Instagram for Creators | https://creators.instagram.com/blog/tips-for-improving-your-reach | primary | 2023-05-31 | yes |
| S5 | What Creators Need To Know ... | Instagram for Creators | https://creators.instagram.com/blog/instagram-recommendations-eligibility-tips-creators | primary | 2022-08-30, upd. 2023-04-25 | yes |
| S6 | Instagram restricts reach of content ... | TechCrunch | https://techcrunch.com/2026/04/30/instagram-restricts-reach-of-content-aggregators-in-new-crackdown/ | news | 2026-04-30 | yes |
| S7 | Instagram expands originality reach penalties | Social Media Today | https://www.socialmediatoday.com/news/instagram-expands-originality-reach-penalties/819016/ | news | 2026-04-30 | yes |
| S8 | Instagram implements new limits on ... | Social Media Today | https://www.socialmediatoday.com/news/instagram-implements-new-limits-on-hashtag-use/808309/ | news | 2025-12-18 | yes |
| S9 | Instagram will recommend longer 3 ... | Social Media Today | https://www.socialmediatoday.com/news/instagram-will-recommend-longer-3-minute-reels/737913/ | news | 2025-01-21 | yes |
| S10 | Instagram updates camera so you ... | PetaPixel | https://petapixel.com/2025/11/25/instagram-updates-camera-so-you-can-film-20-minute-reels | news | 2025-11-25 | yes |
| S11 | Inspiring Creativity That Brings People ... | Meta | https://about.fb.com/news/2025/06/inspiring-creativity-that-brings-people-together/ | primary | 2025-06-12 | yes |
| S12 | New Instagram Features to Help ... | Meta | https://about.fb.com/news/2025/08/new-instagram-features-help-you-connect/ | primary | 2025-08-06 | yes |
| S13 | Instagram's new Your Algorithm tool | TechCrunch | https://techcrunch.com/2025/12/10/instagrams-new-your-algorithm-tool-gives-you-more-control-over-the-reels-you-see | news | 2025-12-10 | yes |
| S14 | Instagram adds retention insights for ... | Social Media Today | https://www.socialmediatoday.com/news/instagram-adds-retention-insights-reels/758464/ | news | 2025-08-24 | yes |
| S15 | Instagram gives creators more insight ... | TechCrunch | https://techcrunch.com/2025/01/29/instagram-gives-creators-more-insight-into-their-reels-performance | news | 2025-01-29 | yes |
| S16 | Instagram improves Insights UI, adds ... | Social Media Today | https://www.socialmediatoday.com/news/instagram-improves-insights-ui-adds-new-metrics/818504/ | news | 2026-04-26 | yes |
| S17 | Instagram API updates | Meta for Developers | https://developers.facebook.com/blog/post/2025/12/03/instragram-api-updates/ | primary | 2025-12-03 | yes |
| S18 | Instagram Media Insights reference | Meta for Developers | https://developers.facebook.com/docs/instagram-platform/reference/instagram-media/insights/ | primary | undated | yes |
| S19 | Partnership ads | Instagram for Creators | https://creators.instagram.com/earn-money/partnership-ads | primary | undated | yes |
| S20 | Boost Your Reels to Reach ... | Instagram for Business | https://business.instagram.com/blog/boost-instagram-reels | primary | 2022-07-19 | yes |
| S21 | What clickable Reels links and ... | Social Media Examiner | https://www.socialmediaexaminer.com/what-clickable-reels-links-and-hashtag-limits-mean-for-your-2026-instagram-strategy/ | practitioner | 2026-03-05 | yes |
| S22 | Instagram begins testing clickable links ... | PetaPixel | https://petapixel.com/2026/03/16/instagram-begins-testing-clickable-links-in-post-captions/ | news | 2026-03-16 | yes |
| S23 | Adam Mosseri is warning Instagram ... | Tubefilter | https://www.tubefilter.com/2026/01/06/adam-mosseri-instagram-warning-generative-ai-deepfakes/ | news | 2026-01-06 | yes |
| S24 | 2026 Instagram Organic Benchmarks | Socialinsider | https://www.socialinsider.io/instagram-benchmarks | vendor | 2026 | yes |
| S25 | Brands see biggest growth on ... | Social Media Today | https://www.socialmediatoday.com/news/brands-see-biggest-growth-on-tiktok-but-organic-reach-is-slowing-on-instagr/812789 | news (vendor data) | 2026-02-22 | yes |
| S26 | Introduction to the TikTok recommendation ... | TikTok | https://www.tiktok.com/transparency/recommendation-system/?lang=hi | primary | undated | yes |
| S27 | How TikTok recommends content (support); ... | TikTok | https://support.tiktok.com/en/getting-started/for-you/t | primary | n/a | unfetchable |
| S28 | Community Guidelines: Integrity and Authenticity | TikTok | https://www.tiktok.com/community-guidelines/en/integrity-authenticity/ | primary | 2024 version | yes |
| S29 | TikTok's new guidelines add subtle ... | TechCrunch | https://techcrunch.com/2025/08/15/tiktoks-new-guidelines-add-subtle-changes-for-live-creators-ai-content-and-more/ | news | 2025-08-15 | yes |
| S30 | Analytics intro | TikTok Creator Academy | https://www.tiktok.com/creator-academy/en/article/tool-analytics-intro | primary | undated | yes |
| S31 | Introducing the new Creator Rewards ... | TikTok Newsroom | https://newsroom.tiktok.com/introducing-the-new-creator-rewards-program?lang=en | primary | 2024-03-18 | yes |
| S32 | TikTok lets users add relevant ... | Social Media Today | https://www.socialmediatoday.com/news/tiktok-lets-users-add-relevant-keywords-to-metadata/818507/ | news | 2026-04-26 | yes |
| S33 | Spark Ads creation guide | TikTok Ads | https://ads.tiktok.com/resources/help/article/spark-ads-creation-guide | primary | undated | yes |
| S34 | About Promote on TikTok | TikTok Ads | https://ads.tiktok.com/resources/help/article/about-promote-on-tiktok?lang=en | primary | upd. 2026-07 | yes |
| S35 | Here's what you should know ... | TechCrunch | https://techcrunch.com/2026/01/23/heres-whats-you-should-know-about-the-us-tiktok-deal | news | 2026-01-23 | yes |
| S36 | Trust in TikTok's growth and ... | EMARKETER | https://www.emarketer.com/content/trust-tiktok-s-growth-algorithm-sways-after-us-transition | news (analyst) | 2026 | yes |
| S37 | 2026 TikTok News timeline for ... | Metricool | https://metricool.com/tiktok-news | vendor | 2026-11-19 | yes |
| S38 | 2026 TikTok Benchmarks | Socialinsider | https://www.socialinsider.io/blog/tiktok-benchmarks/amp/ | vendor | 2026 | yes |
| S39 | How LinkedIn Is Improving the ... | LinkedIn News | https://news.linkedin.com/2026/ImprovingTheFeed | primary | 2026-03-12 | yes |
| S40 | An Industrial-Scale Sequential Recommender for ... | arXiv (LinkedIn authors) | https://arxiv.org/html/2602.12354v1 | study | 2026-02-12 | yes |
| S41 | How LinkedIn's Algorithm Works in ... | Buffer | https://buffer.com/library/linkedin-algorithm/ | vendor | 2025-12-19 | yes |
| S42 | LinkedIn algorithm tweaks lead to ... | Digiday | https://digiday.com/media/linkedin-algorithm-tweaks-lead-to-creators-video-views-slump/ | news | 2025-09-23 | yes |
| S43 | LinkedIn details new creator insights ... | Social Media Today | https://www.socialmediatoday.com/news/linkedin-details-new-creator-insights-options/873675/ | news | 2026-11 | yes |
| S44 | Learn from your content | LinkedIn | https://members.linkedin.com/create-measure | primary | undated | yes |
| S45 | Creator Marketplace and BrandWorks | LinkedIn News | https://news.linkedin.com/2026/how-b2b-brands-can-drive-impact-with-creators-and-stronger-creat | primary | 2026-06-10 | yes |
| S46 | LinkedIn expands in-app mobile post ... | Social Media Today | https://www.socialmediatoday.com/news/linkedin-expands-in-app-mobile-post-boosting/821812/ | news | 2026-06-02 | yes |
| S47 | LinkedIn Help: creator analytics; document ... | LinkedIn | https://www.linkedin.com/help/learning/answer/a704175 | primary | n/a | unfetchable |
| S48 | Instagram Help Center: insights, boosting | Instagram | https://help.instagram.com/iphone-app/788388387972460 | primary | n/a | unfetchable (metadata only) |
| S50 | Introducing a new way to ... | Instagram | https://about.instagram.com/blog/announcements/reels-algorithm-control | primary | 2025-12 | unfetchable (metadata only) |
| S51 | Share a post with multiple photos or videos | Instagram Help Center | https://help.instagram.com/269314186824048/ | primary | undated | yes (2026-12-25) |
| S52 | Instagram now lets users reorder posts on their profile grid | MacRumors | https://macrumors.com/2026/06/09/instagram-now-lets-users-reorder-posts | news | 2026-06-09 | yes (2026-12-25) |
| S53 | Reorder your grid | Instagram (@creators on Threads) | https://www.threads.com/@creators/post/DZVLfxcgPXu | primary | 2026-06 | unfetchable (robots) |
| S54 | Meta adds audio links and reference Reels to Edits | Social Media Today | https://socialmediatoday.com/news/meta-adds-audio-links-and-reference-reels-to-edits/833192 | news | 2026-10-15 | yes (2026-12-25) |
| S55 | Meta adds audio links ... drops series linking | Net Influencer | https://www.netinfluencer.com/meta-adds-audio-links-trending-insights-and-reference-reels-to-edits-drops-series-linking/ | news | 2026-10-19 | yes (2026-12-25) |
| S56 | Meta tests Series for episodic Reels | TechCrunch | https://techcrunch.com/2026/06/02/meta-tests-series-for-episodic-reels-on-instagram-and-facebook/ | news | 2026-06-02 | yes (2026-12-25) |
| S57 | Instagram long-form video | Metricool | https://metricool.com/instagram-long-form-video/ | vendor | 2026-12-21 | yes (2026-12-25) |
| S58 | Pin a post to the top of your profile | Instagram Help Center | https://help.instagram.com/318456537074409 | primary | undated | yes (2026-12-25) |
