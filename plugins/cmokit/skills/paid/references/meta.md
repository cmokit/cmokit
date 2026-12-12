---
schema_version: 1
as_of: 2026-12-02
last_full_review: 2026-11-29
---

# Meta: Instagram and Facebook ads

What a brand needs on Meta to promote a post, what each change does, how to find what is wrong, and
a browser guide for each step with no API. Kept current by the monthly refresh, like the content
skill's AI content rules: see that skill's `references/REFRESH.md`. Each entry has its source,
evidence, `verified_on` and `status` (`current`, `needs_verification` or `unfetchable`). A guide's
`current` means a Meta help article supports it as written; the live page may still differ, so
follow the guide and say so when it does.

API notes are for Graph API v27.0. Tool names are CMOKit's paid tools, used only when they are in
your tool list.

## Changed

* 2026-12-11: A boost for messages (M-13), as `boost_propose`, `boost_approve` and `boost_results` run
  it, judged by the conversations it starts. Click to Instagram Direct ads and Ads Action Stats pages
  read on 2026-12-11.
* 2026-12-02: Partnership ads (M-5) run a creator's post by the ad code they share, found with the
  Advertisable Content Discovery API, as `boost_propose` and `boost_approve` do; the brand shares its
  own code with a creator by MG-9. Partnership ads overview, creation, boost an existing post,
  Content Discovery API, account-level and post-level permissioning pages read on 2026-12-02.
* 2026-12-02: A boost aims at the brand's audience (M-11): countries or a place and radius, ages and
  languages; and an ad aimed at the EU says who pays and who benefits (M-12). Basic and Advanced
  Targeting, Targeting Search, Ad Set and Ad Account pages read on 2026-12-02.
* 2026-12-01: Boost results read link clicks (M-8), so a boost for visits is judged by them. Ad
  Insights reference read on 2026-12-01.
* 2026-12-01: A boost for visits (M-10), as `boost_propose` and `boost_approve` run it. Use Posts as
  Instagram Ads guide, Ad Set and Campaign reference pages read on 2026-12-01.
* 2026-12-01: Changing a running boost (M-9), as `boost_change` and the boost card do it. Ad Set
  reference page read verbatim and Campaign reference page read on 2026-12-01.
* 2026-11-30: How a boost runs (M-8), as `boost_propose`, `boost_results` and the boost card run it,
  and troubleshooting rows for a post that can't be promoted and a budget below Meta's minimum.
  Campaign, Ad Set, Ad Creative, Ad Account, IG Media, Insights and changelog pages read on
  2026-11-30.
* 2026-11-30: The setup chain reads Pages from the system user's `assigned_pages` and an ad account's
  Instagram accounts from `connected_instagram_accounts`, as `setup_check` does. Ad Account and System
  User reference pages read on 2026-11-30.
* 2026-11-29: First version. Developer pages read on 2026-11-28; Help Center articles read in a
  browser on 2026-11-29.

## The setup chain

Check in this order, and fix the first missing piece first.

| Piece | Ready when | Read it by |
|---|---|---|
| 1. Instagram is a professional account | Creator or Business | The account appears in a shared Page's `instagram_business_account`, or the profile shows the professional dashboard |
| 2. A Facebook Page | The person has full control of a Page | `/{system-user-id}/assigned_pages` |
| 3. A business portfolio | It holds the Page and the Instagram account | Meta Business Suite settings, "Accounts" |
| 4. Instagram linked to the Page | The Page has an `instagram_business_account` | `/{page-id}?fields=instagram_business_account` |
| 5. An ad account | Active, in the portfolio | `account_status` 1 |
| 6. The ad account can run Instagram ads | Assigned to the Instagram account, and the person has a task on it | `/{ad-account-id}/connected_instagram_accounts` lists it, no error 1815199; `user_tasks` includes `ADVERTISE` or `MANAGE` |
| 7. A payment method | Added | `funding_source` set |
| 8. A spend limit | The one the person named | `spend_cap` |

### M-1
- rule: Only professional Instagram accounts (Creator or Business) reach Meta's API; a personal account is invisible to it. Publishing Stories by API needs a Business account. No API switches an account's type.
- source_url: https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-facebook-login
- source_type: primary
- evidence: none quoted; read 2026-11-28.
- verified_on: 2026-11-28
- status: current

### M-2
- rule: An ad needs a Facebook Page even when it runs only on Instagram. The creative carries the Page's ID (`object_id`) and the Instagram account's ID (`instagram_user_id`, formerly `instagram_actor_id`); the Page is not shown on the ad.
- source_url: https://developers.facebook.com/documentation/ads-commerce/marketing-api/guides/instagramads/get-started
- source_type: primary
- evidence: none quoted; read 2026-11-28.
- verified_on: 2026-11-28
- status: current

### M-3
- rule: A posted Instagram post is boosted by API with a creative of `object_id`, `instagram_user_id` and `source_instagram_media_id`. Before boosting, read the media's `boost_eligibility_info` and `copyright_check_information`: copyrighted music, some filters, tappable elements and GIF stickers block a boost.
- source_url: https://developers.facebook.com/documentation/ads-commerce/instagram/ads-api/guides/use-posts-as-ads ; https://developers.facebook.com/docs/instagram-platform/reference/instagram-media/v21.0/
- source_type: primary
- evidence: none quoted; read 2026-11-28.
- verified_on: 2026-11-28
- status: current

### M-4
- rule: An ad account can be created by API for a business portfolio whose admin the person is, up to Meta's limit per portfolio. No API adds a payment method: `funding_source` is read-only. `spend_cap` can be set by API, at most 10 changes a day.
- source_url: https://developers.facebook.com/docs/business-management-apis/business-asset-management/guides/ad-accounts/ ; https://developers.facebook.com/documentation/ads-commerce/marketing-api/reference/ad-account
- source_type: primary
- evidence: none quoted; read 2026-11-28.
- verified_on: 2026-11-28
- status: current

### M-5
- rule: Partnership ads run a creator's post as the brand's ad, from an ad code the creator shares or from permission they give the brand. CMOKit uses the code. It finds the post with the Advertisable Content Discovery API, `GET /{business-id}/partnership-ads-advertisable-content` with the brand's `ig_user_id` and `ad_codes`, which replaced `branded_content_advertisable_medias` (removed on 2026-12-01); it runs only a post whose `partnership_info.ad_eligibility` is `AD_READY`, and passes on its `eligibility_errors` otherwise. The creative is made on `/act_{ad-account-id}/adcreatives` with `object_id` the brand's Page, `branded_content` holding the code as `instagram_boost_post_access_token` and `ad_format` 1 (both names shown), `facebook_branded_content.sponsor_page_id` the brand's Page and `instagram_branded_content.sponsor_id` the brand's Instagram account; the rest of the boost runs as M-8. Meta's guide gives a call to action only for messages, so CMOKit runs a creator's post for engagement. An ad published without the creator's permission waits in a pending delivery state while the creator gets a permission request. The brand's permission is `instagram_branded_content_ads_brand`, with `business_management` and `instagram_basic`. A creator's code can be used by up to 2 partners; turning it off stops new ads, but running ones continue.
- source_url: https://developers.facebook.com/documentation/ads-commerce/marketing-api/ad-creative/partnership-ads/ads-creation/boost-existing-post.md ; https://developers.facebook.com/documentation/ads-commerce/marketing-api/ad-creative/partnership-ads/content-discovery-api.md ; https://developers.facebook.com/documentation/ads-commerce/marketing-api/ad-creative/partnership-ads/ads-creation.md ; https://developers.facebook.com/documentation/ads-commerce/marketing-api/ad-creative/partnership-ads/account-level-permissioning.md ; https://developers.facebook.com/blog/post/2025/03/25/instagram-partnership-ads/ ; https://help.instagram.com/797201308253238
- source_type: primary
- evidence: Read 2026-12-02. Boost page: "Migrate to the Advertisable Content Discovery API before December 1, 2026."; "the instagram_boost_post_access_token provided by the creator"; "object_id field set to your brand's Facebook Page ID". Content Discovery page: "At least one of fb_page_id or ig_user_id is required."; "Look up by partnership ad codes. Max 50." Creation page: "Meta publishes the ad in a pending delivery state". Blog: "Branded content ads are now called partnership ads." No page shows how a list such as `ad_codes` is written in a request; CMOKit sends a JSON array, as Graph API list parameters take. The 2-partner limit is from the Help Center article read on 2026-11-29.
- verified_on: 2026-12-02
- status: current

### M-6
- rule: Every campaign declares its special ad categories (housing, employment, credit or financial products, and social issues, elections or politics), or none. A declared category limits targeting.
- source_url: https://developers.facebook.com/documentation/ads-commerce/marketing-api/audiences/special-ad-category
- source_type: primary
- evidence: none quoted; read 2026-11-28.
- verified_on: 2026-11-28
- status: current

## What each change does

Say this in one line before the change.

| Change | What it changes | What it doesn't |
|---|---|---|
| Personal to professional Instagram | A private account becomes public, and pending follow requests are accepted; insights and ads open up | Followers, posts and the username stay. Switching back to personal removes ads access and disconnects the Page |
| A new Facebook Page | A public Page in the brand's name | Not shown on Instagram ads; posts nothing unless the person does |
| A business portfolio | Holds the brand's Page, Instagram account and ad accounts, with who can use each | A person can create up to 2 |
| Linking Instagram to the Page | Ads, shopping and shared inbox across both | An Instagram account can be in one portfolio at a time |
| An ad account | Where ads run and are billed | Spends nothing until an ad is approved and published |
| A spend limit | The ad account stops delivering once it has spent that much | Not a daily budget |

## Troubleshooting

| Problem | How it shows | Fix |
|---|---|---|
| Instagram is a personal account | Missing from every Page's `instagram_business_account` and from the person's accounts | MG-1 |
| Instagram not linked to a Page | No `instagram_business_account` on any Page | MG-4 |
| Ad account not assigned to Instagram | Error 1815199 | MG-6, or the ads tool assigns it |
| The person has no task on the ad account | `user_tasks` lacks `ADVERTISE` or `MANAGE`; errors 2654, 1713092 | MG-6, by a portfolio admin |
| Ad account disabled or restricted | `account_status` 2, 3, 7 or 101, with `disable_reason` | MG-7 |
| No payment method | `funding_source` empty: ads save but don't deliver | MG-5 |
| Post can't be boosted | `boost_eligibility_info`, `copyright_check_information` | Swap the music for licensed audio, remove stickers or filters, or pick another post |
| No partnership permission | Error 3867105, or the post isn't returned | MG-8: the creator shares a code |
| Partnership code finds no post | `boost_propose` says Meta found no post for it | The creator copies the code again (MG-8); a code turned off finds nothing |
| Partnership ad waits to deliver | The ad's delivery stays pending | The creator accepts the permission request in Instagram (M-5) |
| Missing partnership permission | Error 403 on the content lookup | The ads configuration lacks `instagram_branded_content_ads_brand`; connect again once it has it |
| Token missing a permission or expired | `/me/permissions`, `debug_token`; errors 200, 10, 294 | Connect again with the setup card's button |
| Wrong Page on the ad | Error 1885029 | Use the Page linked to the Instagram account |
| Too many calls | Error 17 or 613 | Wait, then try once |
| Post can't be promoted, or is unavailable | Error 1487472 or 1885557 | Pick another post, or check it is still public |
| Budget below Meta's minimum | Error 100 on the ad set, naming the budget | Raise the budget the person names; the US minimum is about $1 a day |
| Ads aimed at the EU refused | A wrong parameter error naming `dsa_payor` or `dsa_beneficiary` | Ask the person who pays and who benefits, and propose again with both (M-12) |

### M-7
- rule: The codes in the troubleshooting table and their meanings.
- source_url: https://developers.facebook.com/docs/marketing-api/error-reference/ ; https://developers.facebook.com/documentation/ads-commerce/marketing-api/reference/ad-account
- source_type: primary
- evidence: none quoted; read 2026-11-28.
- verified_on: 2026-11-28
- status: current

## How a boost runs

`boost_propose` reads the setup, the post and its `boost_eligibility_info` again, and keeps a
proposal for an hour; nothing at Meta changes. Only the boost card's **Approve and run** calls
`boost_approve`, which does M-8's steps in order, with M-10's for a boost for visits and M-13's for a boost for messages. `boost_results` reads each running ad's insights.
`boost_change` pauses, restarts, stops or changes a running boost as M-9 says; a restart, a higher
budget or a later end waits for the card's **Approve change**, which also calls `boost_approve`.

### M-8
- rule: A boost is a campaign (`OUTCOME_ENGAGEMENT`, made `PAUSED`, `special_ad_categories` sent even when empty, `is_adset_budget_sharing_enabled` sent since v24 when the budget is the ad set's), an ad set (`daily_budget` or `lifetime_budget` in the currency's smallest unit, `start_time`, `end_time`, `billing_event` `IMPRESSIONS`, `optimization_goal` `POST_ENGAGEMENT`, `destination_type` `ON_POST`, targeting with countries or a place, ages and languages (M-11), `publisher_platforms` `instagram` and `targeting_automation.advantage_audience` set explicitly, since v23), a creative of `object_id`, `instagram_user_id` and `source_instagram_media_id`, and an ad, after which the campaign is set `ACTIVE`. A daily budget needs more than 24 hours between start and end. `advantage_audience` 1 fixes the top age at 65, so CMOKit sends 0 to keep the audience the person approved. The ad account's `spend_cap` reads in the currency's smallest unit and is written in the currency itself; 0 means none. Insights give `spend`, `impressions`, `reach`, `clicks` (all clicks) and `inline_link_clicks` (clicks on the ad's link, the number a boost for visits is judged by) as numeric strings, `spend` in the currency itself; `date_preset` `maximum` covers the ad's whole life. `boost_eligibility_info` needs Facebook Login (graph.facebook.com); Meta doesn't document its shape.
- source_url: https://developers.facebook.com/docs/graph-api/reference/adcampaigngroup/ ; https://developers.facebook.com/documentation/ads-commerce/marketing-api/reference/ad-campaign ; https://developers.facebook.com/documentation/ads-commerce/graph-api/reference/adgroup/insights ; https://developers.facebook.com/documentation/ads-commerce/marketing-api/marketing-api-changelog/version24.0 ; https://developers.facebook.com/documentation/ads-commerce/marketing-api/audiences/reference/targeting-expansion/advantage-audience ; https://developers.facebook.com/documentation/ads-commerce/marketing-api/reference/ad-account ; https://developers.facebook.com/docs/graph-api/reference/adgroup/insights/ ; https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media
- source_type: primary
- evidence: Ad Insights reference (v25.0 examples), read 2026-12-01: `clicks` is "The number of clicks on your ads."; `cost_per_inline_link_click` is "The average cost of each inline link click." Its description of `inline_link_clicks`, clicks on links to destinations on or off Meta with a fixed 1-day-click window, was read only in a summary. Other fields read 2026-11-30, none quoted. The Ad Account page gives `spend_cap` in cents when read and in dollars when updated; CMOKit follows both.
- verified_on: 2026-11-30
- status: current

### M-9
- rule: A running boost is paused by setting its campaign's `status` to `PAUSED`, which pauses its active ad sets and ads (their `effective_status` reads `CAMPAIGN_PAUSED`), and restarted by setting it to `ACTIVE`; status values other than `ACTIVE` and `PAUSED` are for updates only. Stopping sets it to `ARCHIVED`: an archived ad set can change only its name and status, and its status only to `DELETED`, so a stopped boost can't run again. A new budget is the ad set's `daily_budget` or `lifetime_budget`, the same one it was made with, in the currency's smallest unit; a new end is its `end_time`, in ISO-8601. A lower budget, daily or lifetime, must be at least 10% more than the amount already spent, and no lower than the ad set's minimum budget; Meta refuses one that isn't, and `boost_change` passes the refusal on.
- source_url: https://developers.facebook.com/documentation/ads-commerce/marketing-api/reference/ad-campaign ; https://developers.facebook.com/docs/graph-api/reference/adcampaigngroup/
- source_type: primary
- evidence: Campaign page (v26.0): "If this status is PAUSED, all its active ad sets and ads will be paused and have an effective status CAMPAIGN_PAUSED." Ad Set page (updated Nov 11, 2026): "Only ACTIVE and PAUSED are valid for creation. The other statuses can be used for update."; "When updating a set's lifetime or daily budget to a lower value, the new value must be at least 10% greater than the current amount spent already."; "if an ad set has a $1000 lifetime budget and has spend $300 so far, the lowest new lifetime budget would be $330."; "Since v2.4, ad sets have a minimum required budget. Any update must take that into consideration."; "An archived ad set can only update two fields: name and campaign_status."; "The campaign_status field can only be changed to DELETED."; "To update the end_time of an ad set, using ISO-8601 date-time format". Neither page says whether `end_time` can be moved earlier or must be in the future, so CMOKit asks for an end at least an hour away and passes on any refusal. The Campaign page's own archived rule was read only in a summary.
- verified_on: 2026-12-01
- status: current

### M-10
- rule: A boost for visits runs M-8's steps with three differences: the campaign's `objective` is `OUTCOME_TRAFFIC`, the ad set's `optimization_goal` is `LINK_CLICKS` with `destination_type` `WEBSITE` (`billing_event` stays `IMPRESSIONS`), and the creative of the brand's own post adds a `call_to_action` of type `LEARN_MORE` whose `value.link` is the piece's tracked link for Instagram. Posts with copyrighted music or interactive elements such as filters can't be boosted either way. `LANDING_PAGE_VIEWS` is also allowed for traffic to a website, but CMOKit uses `LINK_CLICKS`, which needs no pixel.
- source_url: https://developers.facebook.com/documentation/ads-commerce/instagram/ads-api/guides/use-posts-as-ads ; https://developers.facebook.com/documentation/ads-commerce/marketing-api/reference/ad-campaign ; https://developers.facebook.com/docs/graph-api/reference/adcampaigngroup/
- source_type: primary
- evidence: Use Posts as Instagram Ads: "If you would like, you can update the `call_to_action` field for your promotion.", with the example `call_to_action="{'type':'LEARN_MORE','value':{'link': '<YOUR_LINK>'}}"`; "Media posts containing copyrighted musics or interactive elements such as filters can not be boosted." Ad Set page (updated Nov 11, 2026), its objective table's Traffic and Website row: "{OFFSITE_CONVERSIONS, ONSITE_CONVERSIONS, LANDING_PAGE_VIEWS, LINK_CLICKS, IMPRESSIONS, REACH}"; "LINK_CLICKS: Optimize for people more likely to click in the link of the ad."; `destination_type` lists `WEBSITE`. Campaign page (v26.0) lists `OUTCOME_TRAFFIC` among the objectives and maps the old `LINK_CLICKS` objective to it. No page says whether a pixel is needed for `LANDING_PAGE_VIEWS`.
- verified_on: 2026-12-01
- status: current

### M-11
- rule: A boost aims at one of the brand's audiences, by its saved targeting. `geo_locations` takes `countries` (two-letter codes), or `custom_locations` with an `address_string` (a street address, no postal code, no PO box alone), a `radius` of 1 to 80 kilometres and `distance_unit` `kilometer`. CMOKit sends one or the other, never both, since no page says how Meta reads the two together. `age_min` defaults to 18 and must be 13 or higher; `age_max` must be 65 or lower; CMOKit keeps ages from 18 to 65. `locales` takes up to 50 of Meta's numeric language keys, which `GET /search` with `type=adlocale` and `q` finds by name, answering each `key` and `name`; CMOKit saves languages by Meta's names and looks each up when it proposes a boost.
- source_url: https://developers.facebook.com/documentation/ads-commerce/marketing-api/audiences/reference/basic-targeting ; https://developers.facebook.com/documentation/ads-commerce/marketing-api/audiences/reference/advanced-targeting ; https://developers.facebook.com/documentation/ads-commerce/marketing-api/audiences/reference/targeting-search
- source_type: primary
- evidence: Basic Targeting (updated Feb 19, 2026): custom locations take a radius "from .63 to 50 miles, or 1 to 80 kilometers"; `address_string` is an "Address at latitude/longitude, such as 1601 Willow Rd, Menlo Park, CA. Suggested format: street number street name, city, state/province, country. Exclude postal codes."; "PO Box alone is not supported in address_string."; `age_min`: "Minimum age. Defaults to 18. If used, must be 13 or higher."; `age_max`: "Maximum age. If used, must be 65 or lower." Advanced Targeting, Locales: "Provide an ID for the language, such as 5 for German.", limit 50. Targeting Search: the `adlocale` example answers `{"key": 6, "name": "English (US)"}`. No page says what Meta does with `countries` and `custom_locations` together; Basic Targeting's custom location example sends no countries, and the page also says "You must specify at least one country in targeting, unless you use a Custom Audience", in its demographics section.
- verified_on: 2026-12-02
- status: current

### M-12
- rule: An ad set aimed at the EU says who pays for its ads and who they benefit, in `dsa_payor` and `dsa_beneficiary`, both strings, sent together. Without them, and without the ad account's `default_dsa_payor` and `default_dsa_beneficiary`, which Meta fills in for itself, Meta refuses the ad set. Meta keeps neither for an ad set aimed elsewhere. CMOKit counts a boost as aimed at the EU when any of its countries, or its place's country, is a member state; Meta's list of associated territories, which count too, is on a page CMOKit hasn't read, so its refusal there is answered by giving both.
- source_url: https://developers.facebook.com/documentation/ads-commerce/marketing-api/reference/ad-campaign ; https://developers.facebook.com/documentation/ads-commerce/marketing-api/reference/ad-account
- source_type: primary
- evidence: Ad Set page (updated Nov 11, 2026), Targeting European Union Ads: "Ad sets targeted to the EU and/or associated territories ... are required to provide beneficiary information (who benefits from the ad running), and payer information (who pays for the ad)."; "without the required information, the API will respond with a wrong parameter error."; "For ad sets targeting regions other than the EU and/or associated territories, that information will not be saved even if it is provided."; "Do not pass only one of them and expect the API to set the other one to be the same value." Fields: `dsa_payor` "The payor of all ads in this ad set.", `dsa_beneficiary` "The beneficiary of all ads in this ad set." Ad Account page: `default_dsa_payor` "This is the default value for creating L2 object of dsa_payor". The page's error subcodes and any length limit were read only in a summary, so CMOKit names neither.
- verified_on: 2026-12-02
- status: current

### M-13
- rule: A boost for messages runs M-8's steps with three differences: the campaign's `objective` stays `OUTCOME_ENGAGEMENT`, the ad set's `optimization_goal` is `CONVERSATIONS` with `destination_type` `INSTAGRAM_DIRECT` and `promoted_object` `{"page_id": <the Page>}` (`billing_event` stays `IMPRESSIONS`), and the creative of the brand's own post adds a `call_to_action` of type `INSTAGRAM_MESSAGE` whose `value.link` is `https://www.instagram.com`, as Meta's example for an existing post gives it. The ad shows a Send message button that opens a conversation in the brand's Instagram inbox. Meta reviews the ad first, and its `effective_status` reads `PENDING_REVIEW` until then. Insights count the conversations it started among `actions`, as `onsite_conversion.messaging_conversation_started_7d`, the number a boost for messages is judged by. A partnership ad runs for engagement only.
- source_url: https://developers.facebook.com/docs/marketing-api/ad-creative/messaging-ads/click-to-instagram ; https://developers.facebook.com/docs/marketing-api/reference/ads-action-stats
- source_type: primary
- evidence: Click to Instagram Direct ads: "Supported objectives are OUTCOME_ENGAGEMENT, OUTCOME_SALES, and OUTCOME_TRAFFIC."; the ad set example sends `billing_event=IMPRESSIONS`, `destination_type=INSTAGRAM_DIRECT`, `optimization_goal=CONVERSATIONS` and `promoted_object` with `page_id`; the existing Instagram post example sends `object_id`, `instagram_user_id`, `source_instagram_media_id` and a `call_to_action` of type `INSTAGRAM_MESSAGE` with `value.link` `https://www.instagram.com`; "Your ad will be reviewed by Meta, and the effective_status will be PENDING_REVIEW." Ads Action Stats lists `onsite_conversion.messaging_conversation_started_7d` as messaging conversations started.
- verified_on: 2026-12-11
- status: current

## Browser guides

For each step with no API: the page, what to click or fill, what the page shows when done, and how
to confirm it. Labels are Meta's, in quotes. Do the desktop web flow in your browser. Steps marked
app-only are given to the person to do in the Instagram app, one at a time.

### MG-1
- step: Switch Instagram to a professional account (Creator or Business).
- page: https://www.instagram.com/, signed in as the brand's account.
- do: "More", then "Settings". Under "For professionals", "Account type and tools", then "Switch to professional account". Choose "Creator" or "Business" (Business for a company or shop, Creator for a person), "Next", pick a category, "Done", then "Continue". Add contact details and "Save", or "Don't use my contact info", then "Done".
- done_when: The account shows the professional dashboard.
- confirm: The account appears as an Instagram business account once linked to a Page (MG-4).
- app: Profile, then the menu, "Account type and tools", "Switch to professional account".
- source_url: https://help.instagram.com/502981923235522
- source_type: primary
- evidence: "If your personal account is private, switching to a professional account will make it public."
- verified_on: 2026-11-29
- status: current

### MG-2
- step: Create a business portfolio.
- page: https://business.facebook.com/
- do: The menu below "Home" at the top left, then "Create a business portfolio". Enter the brand's name, with no special characters, and the person's name and business email if asked, then "Create".
- done_when: The portfolio opens, and Meta emails the business address to confirm.
- confirm: The portfolio is listed in the person's `/me/businesses`.
- source_url: https://www.facebook.com/business/help/1710077379203657
- source_type: primary
- evidence: "The name of your business portfolio cannot contain special characters."
- verified_on: 2026-11-29
- status: current

### MG-3
- step: Create a Facebook Page.
- page: https://www.facebook.com/, signed in as the person.
- do: "Pages" in the left menu, "Create page", "Public page", "Next", "Get started". Enter the brand's name and a category, optionally a bio, then "Create Page". Fill what the person has given (contact, location, hours), "Next"; add the brand's profile photo, "Next"; "Skip" WhatsApp; "Next" past inviting friends; "Done".
- done_when: The new Page opens.
- confirm: The Page appears in `/me/accounts`.
- source_url: https://www.facebook.com/help/104002523024878
- source_type: primary
- evidence: "Select Public page, then click Next."
- verified_on: 2026-11-29
- status: current

### MG-4
- step: Add the Instagram account to the portfolio, and link it to the Page.
- page: https://business.facebook.com/latest/settings
- do: Under "Accounts", "Instagram accounts", then "Add", "Add Instagram account". A window opens for Instagram's sign-in: the person signs in there themselves, and enters any two-factor code. Then "Confirm". The Page and the Instagram account must be in the same portfolio, and the person needs full control of the Page.
- done_when: A confirmation message, and the account listed under "Instagram accounts".
- confirm: `/{page-id}?fields=instagram_business_account` returns the account.
- app: Profile, "Edit profile", "Public business information" (Business) or "Profile information" (Creator), "Page", "Connect or create", "Continue", "Login to Facebook", choose the Page, "Connect".
- source_url: https://www.facebook.com/business/help/620548115562686 ; https://www.facebook.com/business/help/898752960195806
- source_type: primary
- evidence: "Your professional account is now connected to a Facebook Page."
- verified_on: 2026-11-29
- status: current

### MG-5
- step: Add a payment method to the ad account. The person types the card.
- page: https://business.facebook.com/latest/billing_hub
- do: Open the brand's ad account, "Payment settings" in the left menu, then "Add payment method". Tell the person to choose the method and type the card on that page; never type it yourself. An account set up for prepaid funds adds money instead.
- done_when: The method is listed under "Payment settings".
- confirm: The ad account's `funding_source` is set.
- source_url: https://www.facebook.com/business/help/132073386867900
- source_type: primary
- evidence: "You need to add a payment method to your Meta ad account before you can publish an ad in Meta Ads Manager or Meta Business Suite."
- verified_on: 2026-11-29
- status: current

### MG-6
- step: Give a person a task on the ad account or the Page, where the API refuses.
- page: https://business.facebook.com/latest/settings
- do: "People", the person's name, "Assign assets", pick the ad account or Page, turn on only the tasks they need, then "Assign assets". If "People" isn't shown, the signed-in person doesn't have full control of the portfolio: say who does.
- done_when: The asset is listed under that person.
- confirm: The ad account's `assigned_users` includes them, with the task.
- source_url: https://www.facebook.com/business/help/325571851329683
- source_type: primary
- evidence: "Assign only the level of access that people need to complete their work."
- verified_on: 2026-11-29
- status: current

### MG-7
- step: A disabled or restricted ad account.
- page: https://www.facebook.com/business-support-home
- do: "Account Overview", then the restricted account. Read the "What you can do" section and tell the person what Meta asks, such as confirming their identity or requesting a review. Only an admin can request a review. Never work round a restriction.
- done_when: The account shows the review requested.
- confirm: `account_status` returns 1.
- source_url: https://www.facebook.com/business/help/422289316306981
- source_type: primary
- evidence: "To request a review, you must be an admin on the account."
- verified_on: 2026-11-29
- status: current

### MG-8
- step: A creator shares a partnership ad code for their post. App-only: give these to the creator.
- do: On a new post, "Partnership label & ads", turn on "Get partnership ad code", "Share", then copy the code. On a posted one: the post's three dots, "Partnership label & ads", the toggle, "Copy". They send the code to the brand.
- done_when: The brand has the code.
- confirm: The ads tool finds the post by its code.
- source_url: https://help.instagram.com/797201308253238 ; https://help.instagram.com/1168446653551639
- source_type: primary
- evidence: "Branded content ads are now called partnership ads."
- verified_on: 2026-11-29
- status: current

### MG-9
- step: The brand shares a partnership ad code for its own post, so a creator can run it as their ad. App-only: the brand does this in its own Instagram app.
- do: On a new post, "Partnership label & ads", turn on "Get partnership ad code", "Share", then copy the code. On a posted one: the post's three dots, "Partnership label & ads", the toggle, "Copy". Send the code to the creator.
- done_when: The creator has the code.
- confirm: The creator says their ad runs.
- source_url: https://help.instagram.com/797201308253238 ; https://help.instagram.com/1168446653551639
- source_type: primary
- evidence: "Branded content ads are now called partnership ads." The same steps as MG-8, done by the post's owner, which here is the brand.
- verified_on: 2026-12-02
- status: current
